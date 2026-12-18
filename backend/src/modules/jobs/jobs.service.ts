import { Prisma } from '@prisma/client';
import { mapLimit } from '../../shared/concurrency/map-limit';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  TimeoutError,
  withTimeout,
} from '../../shared/concurrency/with-timeout';
import {
  backoffSeconds,
  isPermanentFailure,
  LEASE_SECONDS,
  MAX_ATTEMPTS,
} from '../../infra/outbox/delivery-policy';
import { MAILER, type Mailer } from '../../infra/mail/mailer';
import type { OutboxJob } from '../../infra/outbox/outbox';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../../infra/payments/payment-gateway';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { enqueueMail } from '../../infra/outbox/outbox';
import { lockOrder, releaseStock } from '../orders/order-state';
import { releasePromocode } from '../promocodes/promocode-usage';
import { PaymentsService } from '../payments/payments.service';
import { RefundsService } from '../refunds/refunds.service';
import type { Jobs } from '../../infra/jobs/jobs';

const CLEANUP_BATCH = 5000;
const CLEANUP_MAX_ROUNDS = 20;
const RECONCILE_BATCH = 100;
const RECONCILE_PARALLEL = 8;
const YOUNG_RECHECK_SECONDS = 30;
const OLD_RECHECK_SECONDS = 8 * 60;

type Claimed = { id: string; attempts: number } & OutboxJob;

@Injectable()
export class JobsService implements Jobs {
  private readonly logger = new Logger(JobsService.name);
  private readonly mailTimeoutMs: number;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {
    this.mailTimeoutMs = Number(config.get('MAIL_TIMEOUT_MS') ?? 15_000);
  }

  async expireOrders() {
    const overdue = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM orders
      WHERE status = 'PENDING_PAYMENT' AND expires_at < now()
      ORDER BY expires_at
      LIMIT 1000
    `;

    for (const { id } of overdue) {
      try {
        await this.expireOrder(id);
      } catch (error) {
        this.logger.error(`Expiring order ${id} failed: ${String(error)}`);
      }
    }
  }

  private expireOrder(id: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, id);
      if (order?.status !== 'PENDING_PAYMENT') return;

      await releaseStock(tx, order.items);
      await releasePromocode(tx, order);
      await tx.order.update({
        where: { id },
        data: {
          status: 'EXPIRED',
          events: { create: { status: 'EXPIRED' } },
        },
      });
      await enqueueMail(tx, 'ORDER_EXPIRED', order);
    });
  }

  async reconcilePayments() {
    const batch = await this.prisma.$queryRaw<{ provider_id: string }[]>`
      UPDATE payments
      SET next_check_at = now() + CASE
            WHEN created_at > now() - interval '30 minutes'
              THEN make_interval(secs => ${YOUNG_RECHECK_SECONDS})
            ELSE make_interval(secs => ${OLD_RECHECK_SECONDS})
          END
      WHERE id IN (
        SELECT id FROM payments
        WHERE status = 'PENDING' AND provider_id IS NOT NULL
          AND created_at > now() - interval '48 hours'
          AND next_check_at <= now()
        ORDER BY created_at DESC
        LIMIT ${RECONCILE_BATCH}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING provider_id
    `;

    await mapLimit(batch, RECONCILE_PARALLEL, async ({ provider_id: id }) => {
      try {
        const status = await this.gateway.getPaymentStatus(id);
        if (status !== 'PENDING') await this.payments.apply(id, status);
      } catch (error) {
        this.logger.warn(`Reconciling ${id} failed: ${String(error)}`);
      }
    });
  }

  async cleanup() {
    const rules = [
      Prisma.sql`DELETE FROM webhook_events WHERE id IN (
        SELECT id FROM webhook_events
        WHERE received_at < now() - interval '90 days' LIMIT ${CLEANUP_BATCH})`,
      Prisma.sql`DELETE FROM payment_request_logs WHERE id IN (
        SELECT id FROM payment_request_logs
        WHERE created_at < now() - interval '90 days' LIMIT ${CLEANUP_BATCH})`,
      Prisma.sql`DELETE FROM processed_webhook_events WHERE event_id IN (
        SELECT event_id FROM processed_webhook_events
        WHERE processed_at < now() - interval '30 days' LIMIT ${CLEANUP_BATCH})`,
      Prisma.sql`DELETE FROM outbox_messages WHERE id IN (
        SELECT id FROM outbox_messages
        WHERE status = 'DONE' AND created_at < now() - interval '30 days'
        LIMIT ${CLEANUP_BATCH})`,
    ];
    for (const rule of rules) {
      for (let round = 0; round < CLEANUP_MAX_ROUNDS; round++) {
        const deleted = await this.prisma.$executeRaw(rule);
        if (deleted < CLEANUP_BATCH) break;
      }
    }
  }

  drain() {
    return this.relay(true);
  }

  async relay(ignoreBackoff = false) {
    const skip: string[] = [];
    for (;;) {
      const message = await this.claim(ignoreBackoff, skip);
      if (!message) return;
      skip.push(message.id);
      await this.deliver(message);
    }
  }

  private async claim(ignoreBackoff: boolean, skip: string[]) {
    const [message] = await this.prisma.$queryRaw<Claimed[]>`
      UPDATE outbox_messages
      SET status = 'PROCESSING',
          attempts = attempts + 1,
          locked_until = now() + make_interval(secs => ${LEASE_SECONDS})
      WHERE id = (
        SELECT id FROM outbox_messages
        WHERE ((status = 'PENDING' AND (${ignoreBackoff} OR next_attempt_at <= now()))
               OR (status = 'PROCESSING' AND locked_until < now()))
          AND NOT (id = ANY(${skip}::uuid[]))
        ORDER BY (type = 'refund') DESC, created_at
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id, attempts, type, payload
    `;
    return message;
  }

  private async deliver(message: Claimed) {
    try {
      if (message.type === 'mail') {
        await withTimeout(
          this.mailer.send(message.payload),
          this.mailTimeoutMs,
        );
      } else {
        await this.refunds.process(message.payload.refundId);
      }
    } catch (error) {
      await this.fail(message, error);
      return;
    }
    await this.prisma.$executeRaw`
      UPDATE outbox_messages
      SET status = 'DONE', locked_until = NULL
      WHERE id = ${message.id}::uuid AND status = 'PROCESSING' AND attempts = ${message.attempts}
    `;
  }

  private async fail(message: Claimed, error: unknown) {
    this.logger.warn(`Outbox ${message.id} failed: ${String(error)}`);
    if (error instanceof TimeoutError && message.type === 'mail') return;

    if (isPermanentFailure(error) || message.attempts >= MAX_ATTEMPTS) {
      await this.deadLetter(message, error);
      return;
    }
    await this.prisma.$executeRaw`
      UPDATE outbox_messages
      SET status = 'PENDING', locked_until = NULL,
          last_error = ${String(error).slice(0, 500)},
          next_attempt_at = now() + make_interval(secs => ${backoffSeconds(message.attempts)})
      WHERE id = ${message.id}::uuid AND status = 'PROCESSING' AND attempts = ${message.attempts}
    `;
  }

  private async deadLetter(message: Claimed, error: unknown) {
    this.logger.error(`Outbox ${message.id} gave up: ${String(error)}`);
    await this.prisma.$transaction(async (tx) => {
      const given = await tx.$executeRaw`
        UPDATE outbox_messages
        SET status = 'FAILED', locked_until = NULL, last_error = ${String(error).slice(0, 500)}
        WHERE id = ${message.id}::uuid AND status = 'PROCESSING' AND attempts = ${message.attempts}
      `;
      if (given === 1 && message.type === 'refund') {
        await this.refunds.markFailed(tx, message.payload.refundId);
      }
    });
  }
}
