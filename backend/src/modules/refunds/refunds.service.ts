import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  PAYMENT_GATEWAY,
  type PaymentGateway,
} from '../../infra/payments/payment-gateway';
import { enqueueMail, enqueueRefund } from '../../infra/outbox/outbox';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { lockOrder, refundedUnits, releaseStock } from '../orders/order-state';
import { calculateLineRefund } from './calculate-line-refund';
import { CreateRefundDto, RefundItemDto } from './dto/create-refund.dto';
import type { Tx } from '../../infra/prisma/tx';

type Order = NonNullable<Awaited<ReturnType<typeof lockOrder>>>;

const invalid = (message: string) =>
  new BadRequestException({ code: 'VALIDATION_ERROR', message });

@Injectable()
export class RefundsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
  ) {}

  async create(orderId: string, dto: CreateRefundDto, requestKey: string) {
    const hasAmount = dto.amount != null;
    if (hasAmount === (dto.items != null)) {
      throw invalid('Provide either amount or items');
    }
    const idempotencyKey = `${orderId}:${requestKey}`;

    return this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, orderId);
      if (!order) throw new NotFoundException('Order not found');

      const replay = await tx.refund.findUnique({ where: { idempotencyKey } });
      if (replay) return replay;

      if (!['PAID', 'SHIPPED', 'DELIVERED'].includes(order.status)) {
        throw new ConflictException({
          code: 'ORDER_NOT_REFUNDABLE',
          message: `An order in status ${order.status} cannot be refunded`,
        });
      }

      const lines = dto.items ? await this.price(tx, order, dto.items) : [];
      const amount = dto.amount ?? lines.reduce((sum, l) => sum + l.amount, 0);
      if (amount === 0) throw invalid('These items have nothing to refund');

      const refundedAmount = order.refundedAmount + amount;
      if (refundedAmount > order.total) {
        throw new ConflictException({
          code: 'REFUND_EXCEEDS_PAID',
          message: 'Refunds cannot exceed the paid amount',
          details: { available: order.total - order.refundedAmount },
        });
      }

      const refund = await tx.refund.create({
        data: {
          orderId,
          amount,
          reason: dto.reason,
          idempotencyKey,
          items: {
            create: (dto.items ?? []).map((item) => ({
              orderItemId: item.orderItemId,
              quantity: item.quantity,
              restock: item.restock ?? false,
            })),
          },
        },
      });

      await releaseStock(
        tx,
        lines.filter((line) => line.restock),
      );
      const full = refundedAmount === order.total;
      await tx.order.update({
        where: { id: orderId },
        data: {
          refundedAmount,
          ...(full && {
            status: 'REFUNDED',
            events: { create: { status: 'REFUNDED' } },
          }),
        },
      });
      await enqueueRefund(tx, refund.id);
      return refund;
    });
  }

  async retry(orderId: string, failedId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await lockOrder(tx, orderId);
      const failed = await tx.refund.findFirst({
        where: { id: failedId, orderId },
      });
      if (!order || !failed) throw new NotFoundException('Refund not found');
      if (failed.status !== 'FAILED') {
        throw new ConflictException({
          code: 'REFUND_NOT_FAILED',
          message: 'Only a failed refund can be retried',
        });
      }

      const idempotencyKey = `retry:${failed.id}`;
      const previous = await tx.refund.findUnique({
        where: { idempotencyKey },
      });
      if (previous?.status === 'FAILED') {
        throw new ConflictException({
          code: 'REFUND_ALREADY_RETRIED',
          message: 'This refund was already retried, retry the newer one',
          details: { refundId: previous.id },
        });
      }
      if (previous) return previous;

      const counted = failed.paymentId === null;
      const refundedAmount = order.refundedAmount + failed.amount;
      if (counted && refundedAmount > order.total) {
        throw new ConflictException({
          code: 'REFUND_EXCEEDS_PAID',
          message: 'Refunds cannot exceed the paid amount',
          details: { available: order.total - order.refundedAmount },
        });
      }

      const refund = await tx.refund.create({
        data: {
          orderId,
          paymentId: failed.paymentId,
          amount: failed.amount,
          reason: failed.reason,
          idempotencyKey,
        },
      });
      if (counted) {
        const full =
          refundedAmount === order.total &&
          ['PAID', 'SHIPPED', 'DELIVERED'].includes(order.status);
        await tx.order.update({
          where: { id: orderId },
          data: {
            refundedAmount,
            ...(full && {
              status: 'REFUNDED',
              events: { create: { status: 'REFUNDED' } },
            }),
          },
        });
      }
      await enqueueRefund(tx, refund.id);
      return refund;
    });
  }

  async quote(orderId: string, items: RefundItemDto[]) {
    return this.prisma.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { items: true },
        });
        if (!order) throw new NotFoundException('Order not found');

        const lines = await this.price(tx, order, items);
        return {
          amount: lines.reduce((sum, line) => sum + line.amount, 0),
          available: order.total - order.refundedAmount,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async process(refundId: string) {
    const refund = await this.prisma.refund.findUniqueOrThrow({
      where: { id: refundId },
      include: { payment: true, order: true },
    });
    if (refund.status !== 'PENDING') return;

    const payment =
      refund.payment ??
      (await this.prisma.payment.findFirst({
        where: {
          orderId: refund.orderId,
          status: 'SUCCEEDED',
          isDuplicate: false,
        },
      }));
    if (!payment?.providerId) {
      throw new Error(`Refund ${refundId} has no provider payment`);
    }

    await this.gateway.createRefund({
      providerId: payment.providerId,
      amount: refund.amount,
      idempotencyKey: refund.id,
    });
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.refund.updateMany({
        where: { id: refundId, status: 'PENDING' },
        data: { status: 'SUCCEEDED' },
      });
      if (count === 1)
        await enqueueMail(tx, 'REFUNDED', refund.order, refund.id);
    });
  }

  async markFailed(tx: Tx, refundId: string) {
    const found = await tx.refund.findUnique({
      where: { id: refundId },
      select: { orderId: true },
    });
    if (!found) return 'no refund to fail';
    const order = await lockOrder(tx, found.orderId);

    const failed = await tx.refund.updateMany({
      where: { id: refundId, status: { not: 'FAILED' } },
      data: { status: 'FAILED' },
    });
    if (failed.count === 0) return 'no refund to fail';

    const refund = await tx.refund.findUniqueOrThrow({
      where: { id: refundId },
    });
    if (!refund.paymentId) {
      const previous =
        order?.status === 'REFUNDED'
          ? await tx.orderEvent.findFirst({
              where: {
                orderId: refund.orderId,
                status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] },
              },
              orderBy: { createdAt: 'desc' },
            })
          : null;
      await tx.order.update({
        where: { id: refund.orderId },
        data: {
          refundedAmount: { decrement: refund.amount },
          ...(previous && {
            status: previous.status,
            events: { create: { status: previous.status } },
          }),
        },
      });
    }
    return 'refund failed';
  }

  private async price(
    tx: Tx,
    order: Pick<Order, 'id' | 'items'>,
    items: RefundItemDto[],
  ) {
    const units = await refundedUnits(tx, order.id);

    return items.map((item) => {
      const line = order.items.find((l) => l.id === item.orderItemId);
      if (!line) throw invalid('Item does not belong to this order');
      const refundedQuantity = units.get(line.id)?.refunded ?? 0;
      if (refundedQuantity + item.quantity > line.quantity) {
        throw new ConflictException({
          code: 'REFUND_EXCEEDS_PAID',
          message: 'More units than were bought and not yet refunded',
        });
      }
      const restocked = units.get(line.id)?.restocked ?? 0;
      if (item.restock && restocked + item.quantity > line.quantity) {
        throw new ConflictException({
          code: 'ALREADY_RESTOCKED',
          message: 'These units were already returned to stock',
          details: { canRestock: line.quantity - restocked },
        });
      }
      return {
        variantId: line.variantId,
        quantity: item.quantity,
        restock: item.restock ?? false,
        amount: calculateLineRefund(
          {
            paid: line.price * line.quantity - line.discount,
            quantity: line.quantity,
            refundedQuantity,
          },
          item.quantity,
        ),
      };
    });
  }
}
