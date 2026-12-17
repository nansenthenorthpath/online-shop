import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { withTimeout } from '../../shared/concurrency/with-timeout';
import { MAILER, type Mailer } from '../../infra/mail/mailer';
import type { OutboxJob } from '../../infra/outbox/outbox';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../../infra/payments/payment-gateway';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { enqueueMail } from '../../infra/outbox/outbox';
import {
  lockOrder,
  releasePromocode,
  releaseStock,
} from '../orders/order-state';
import { PaymentsService } from '../payments/payments.service';
import { RefundsService } from '../refunds/refunds.service';
import type { Jobs } from '../../infra/jobs/jobs';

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
      await this.prisma.$transaction(async (tx) => {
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
  }

  async reconcilePayments() {
    const pending = await this.prisma.payment.findMany({
      where: {
        status: 'PENDING',
        providerId: { not: null },
        createdAt: { gt: new Date(Date.now() - 48 * 60 * 60 * 1000) },
      },
      select: { providerId: true },
    });

    for (const { providerId } of pending) {
      try {
        const status = await this.gateway.getPaymentStatus(providerId!);
        if (status !== 'PENDING')
          await this.payments.apply(providerId!, status);
      } catch (error) {
        this.logger.warn(`Reconciling ${providerId} failed: ${String(error)}`);
      }
    }
  }

  drain() {
    return this.relay(true);
  }

  async relay(ignoreBackoff = false) {
    const failed: string[] = [];
    for (;;) {
      let claimed: string | undefined;
      const step = this.prisma.$transaction(
        async (tx) => {
          const [message] = await tx.$queryRaw<
            ({ id: string; attempts: number } & OutboxJob)[]
          >`
            SELECT id, attempts, type, payload FROM outbox_messages
            WHERE status = 'PENDING'
              AND (${ignoreBackoff} OR next_attempt_at <= now())
              AND NOT (id = ANY(${failed}::uuid[]))
            ORDER BY (type = 'refund') DESC, created_at
            LIMIT 1
            FOR UPDATE SKIP LOCKED
          `;
          if (!message) return false;
          claimed = message.id;

          await tx.$executeRaw`SAVEPOINT outbox_job`;
          try {
            if (message.type === 'mail') {
              await withTimeout(
                this.mailer.send(message.payload),
                this.mailTimeoutMs,
              );
            } else await this.refunds.execute(tx, message.payload.refundId);
          } catch (error) {
            await tx.$executeRaw`ROLLBACK TO SAVEPOINT outbox_job`;
            this.logger.warn(`Outbox ${message.id} failed: ${String(error)}`);
            failed.push(message.id);
            const delay = Math.min(2 ** message.attempts * 10, 3600);
            await tx.$executeRaw`
              UPDATE outbox_messages
              SET attempts = attempts + 1,
                  next_attempt_at = now() + make_interval(secs => ${delay})
              WHERE id = ${message.id}::uuid
            `;
            return true;
          }

          await tx.outboxMessage.update({
            where: { id: message.id },
            data: { status: 'DONE' },
          });
          return true;
        },
        { timeout: 30_000 },
      );
      const more = await step.catch((error: unknown) => {
        if (!claimed) throw error;
        this.logger.warn(`Outbox ${claimed} failed: ${String(error)}`);
        failed.push(claimed);
        return true;
      });
      if (!more) return;
    }
  }
}
