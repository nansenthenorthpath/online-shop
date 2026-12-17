import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { lockOrder } from '../orders/order-state';
import { PaymentsService } from './payments.service';

type Event = {
  id: string;
  type: string;
  paymentId?: unknown;
  refundId?: unknown;
};

@Injectable()
export class WebhooksService {
  private readonly secret: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
  ) {
    this.secret = config.getOrThrow<string>('PAYMENT_WEBHOOK_SECRET');
  }

  async handle(raw: Buffer, signature?: string) {
    const event = this.parse(raw);
    const log = await this.prisma.webhookEvent.create({
      data: {
        eventId: event?.id,
        type: event?.type ?? 'unknown',
        body: raw.toString('utf8').replaceAll('\u0000', ''),
        result: 'received',
      },
    });
    const finish = (result: string) =>
      this.prisma.webhookEvent.update({
        where: { id: log.id },
        data: { result },
      });

    if (!this.isSigned(raw, signature)) {
      await finish('invalid signature');
      throw new UnauthorizedException('Invalid webhook signature');
    }
    if (!event) {
      await finish('malformed');
      throw new BadRequestException('Malformed webhook body');
    }

    try {
      await finish(await this.process(event));
    } catch (error) {
      await finish(`error: ${String(error)}`);
      throw error;
    }
    return { received: true };
  }

  private async process(event: Event): Promise<string> {
    const { paymentId, refundId } = event;
    switch (event.type) {
      case 'payment.succeeded':
      case 'payment.failed':
        if (typeof paymentId !== 'string') {
          throw new BadRequestException('paymentId is required');
        }
        return this.payments.apply(
          paymentId,
          event.type === 'payment.succeeded' ? 'SUCCEEDED' : 'FAILED',
          event.id,
        );
      case 'refund.succeeded':
        return 'acknowledged';
      case 'refund.failed':
        if (typeof refundId !== 'string') {
          throw new BadRequestException('refundId is required');
        }
        return this.failRefund(refundId, event.id);
      default:
        return 'ignored';
    }
  }

  private failRefund(refundId: string, eventId: string) {
    return this.prisma.$transaction(async (tx) => {
      const fresh = await tx.processedWebhookEvent.createMany({
        data: [{ eventId }],
        skipDuplicates: true,
      });
      if (fresh.count === 0) return 'duplicate';

      const found = await tx.$queryRaw<{ order_id: string }[]>`
        SELECT order_id FROM refunds WHERE id::text = ${refundId}
      `;
      if (!found[0]) return 'no refund to fail';
      const order = await lockOrder(tx, found[0].order_id);

      const rows = await tx.$queryRaw<
        { order_id: string; amount: number; payment_id: string | null }[]
      >`
        UPDATE refunds SET status = 'FAILED'
        WHERE id::text = ${refundId} AND status <> 'FAILED'
        RETURNING order_id, amount, payment_id
      `;
      const refund = rows[0];
      if (!refund) return 'no refund to fail';
      if (!refund.payment_id) {
        const previous =
          order?.status === 'REFUNDED'
            ? await tx.orderEvent.findFirst({
                where: {
                  orderId: refund.order_id,
                  status: { in: ['PAID', 'SHIPPED', 'DELIVERED'] },
                },
                orderBy: { createdAt: 'desc' },
              })
            : null;
        await tx.order.update({
          where: { id: refund.order_id },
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
    });
  }

  private isSigned(raw: Buffer, signature?: string): boolean {
    if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
    const expected = createHmac('sha256', this.secret).update(raw).digest();
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  }

  private parse(raw: Buffer): Event | null {
    try {
      const value = JSON.parse(raw.toString('utf8')) as Partial<Event> | null;
      return value &&
        typeof value.id === 'string' &&
        typeof value.type === 'string'
        ? (value as Event)
        : null;
    } catch {
      return null;
    }
  }
}
