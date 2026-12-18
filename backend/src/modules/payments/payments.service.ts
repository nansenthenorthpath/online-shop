import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Payment, Prisma } from '@prisma/client';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../../infra/payments/payment-gateway';
import { enqueueMail, enqueueRefund } from '../../infra/outbox/outbox';
import { PrismaService } from '../../infra/prisma/prisma.service';
import type { AuthUser } from '../../shared/auth/auth.types';
import { reclaimPromocode } from '../promocodes/promocode-usage';
import { claimWebhookEvent } from './webhook-dedupe';
import { buyerAccess } from '../../shared/auth/order-access';
import { lockOrder, reserveStock } from '../orders/order-state';
import type { Tx } from '../../infra/prisma/tx';

type Outcome = 'SUCCEEDED' | 'FAILED';
type Order = NonNullable<Awaited<ReturnType<typeof lockOrder>>>;

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  async start(
    orderId: string,
    requestKey: string,
    buyer: { token?: string; user?: AuthUser },
  ) {
    const allowed = await this.prisma.order.findFirst({
      where: { id: orderId, OR: buyerAccess(buyer.token, buyer.user) },
      select: { id: true },
    });
    if (!allowed) throw new NotFoundException('Order not found');

    const payment = await this.findOrCreate(
      orderId,
      `${orderId}:${requestKey}`,
    );
    if (payment.providerId) return this.view(payment);

    let created: { providerId: string; paymentUrl: string };
    try {
      created = await this.gateway.createPayment({
        orderId,
        amount: payment.amount,
        idempotencyKey: payment.id,
      });
    } catch (error) {
      this.logger.warn(
        `Payment provider refused order ${orderId}: ${String(error)}`,
      );
      throw new BadGatewayException({
        code: 'PAYMENT_PROVIDER_UNAVAILABLE',
        message: 'The payment service is unavailable, try again',
      });
    }

    return this.view(
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: created,
      }),
    );
  }

  async apply(providerId: string, outcome: Outcome, eventId?: string) {
    return this.prisma.$transaction(async (tx) => {
      if (eventId && !(await claimWebhookEvent(tx, eventId))) {
        return 'duplicate';
      }

      const found = await tx.payment.findUnique({ where: { providerId } });
      if (!found) throw new NotFoundException('Unknown payment');
      const order = await lockOrder(tx, found.orderId);
      if (!order) throw new NotFoundException('Unknown order');
      const payment = await tx.payment.findUniqueOrThrow({
        where: { id: found.id },
      });

      if (payment.status === 'SUCCEEDED') return 'already succeeded';
      if (outcome === 'FAILED') {
        await tx.payment.updateMany({
          where: { id: payment.id, status: 'PENDING' },
          data: { status: 'FAILED' },
        });
        return 'failed';
      }
      return this.succeed(tx, order, payment);
    });
  }

  private async succeed(tx: Tx, order: Order, payment: Payment) {
    const paidByAnother = await tx.payment.findFirst({
      where: {
        orderId: order.id,
        id: { not: payment.id },
        status: 'SUCCEEDED',
        isDuplicate: false,
      },
    });
    if (paidByAnother) {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'SUCCEEDED', isDuplicate: true },
      });
      await this.refundInFull(tx, payment, 'The order was already paid');
      return 'duplicate payment, refunding';
    }

    await tx.payment.updateMany({
      where: {
        orderId: order.id,
        id: { not: payment.id },
        status: 'PENDING',
        isDuplicate: false,
      },
      data: { isDuplicate: true },
    });
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'SUCCEEDED', isDuplicate: false },
    });

    if (order.status === 'PENDING_PAYMENT') {
      await this.markPaid(tx, order);
      return 'paid';
    }
    if (order.status === 'EXPIRED' && (await reserveStock(tx, order.items))) {
      await reclaimPromocode(tx, order);
      await this.markPaid(tx, order);
      return 'paid after expiry';
    }

    await this.refundInFull(
      tx,
      payment,
      order.status === 'EXPIRED'
        ? 'The payment arrived late and the items are sold out'
        : 'The order was cancelled before the payment arrived',
    );
    return 'order not payable, refunding';
  }

  private async markPaid(tx: Tx, order: Order) {
    await tx.order.update({
      where: { id: order.id },
      data: {
        status: 'PAID',
        paidAt: new Date(),
        events: { create: { status: 'PAID' } },
      },
    });
    await enqueueMail(tx, 'PAYMENT_RECEIVED', order);
  }

  private async refundInFull(tx: Tx, payment: Payment, reason: string) {
    const refund = await tx.refund.create({
      data: {
        orderId: payment.orderId,
        paymentId: payment.id,
        amount: payment.amount,
        reason,
        idempotencyKey: `auto:${payment.id}`,
      },
    });
    await enqueueRefund(tx, refund.id);
  }

  private async findOrCreate(orderId: string, key: string) {
    const replay = await this.prisma.payment.findUnique({
      where: { idempotencyKey: key },
    });
    if (replay) return replay;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const order = await lockOrder(tx, orderId);
        if (!order) throw new NotFoundException('Order not found');
        if (
          order.status !== 'PENDING_PAYMENT' ||
          order.expiresAt <= new Date()
        ) {
          throw new ConflictException({
            code: 'ORDER_NOT_PAYABLE',
            message: 'This order can no longer be paid',
          });
        }

        const active = await tx.payment.findFirst({
          where: { orderId, status: 'PENDING', isDuplicate: false },
        });
        return (
          active ??
          tx.payment.create({
            data: { orderId, amount: order.total, idempotencyKey: key },
          })
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException({
          code: 'PAYMENT_IN_PROGRESS',
          message: 'A payment for this order is already being created',
        });
      }
      throw error;
    }
  }

  private view(payment: Payment) {
    return {
      id: payment.id,
      status: payment.status,
      amount: payment.amount,
      providerId: payment.providerId,
      paymentUrl: payment.paymentUrl,
    };
  }
}
