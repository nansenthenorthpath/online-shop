import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../infra/prisma/prisma.service';
import { LIMITS } from '../../infra/rate-limit/limits';
import { RateLimiter } from '../../infra/rate-limit/rate-limiter';
import { RefundsService } from '../refunds/refunds.service';
import { PaymentsService } from './payments.service';
import { claimWebhookEvent } from './webhook-dedupe';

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
    private readonly refunds: RefundsService,
    private readonly limiter: RateLimiter,
  ) {
    this.secret = config.getOrThrow<string>('PAYMENT_WEBHOOK_SECRET');
  }

  async handle(raw: Buffer, signature: string | undefined, ip: string) {
    const event = this.parse(raw);
    if (!this.isSigned(raw, signature)) {
      await this.limiter.enforce(
        `webhook-unsigned:${ip}`,
        LIMITS.unsignedWebhooksPerClient,
      );
      await this.prisma.webhookEvent.create({
        data: { type: 'unknown', body: '', result: 'invalid signature' },
      });
      throw new UnauthorizedException('Invalid webhook signature');
    }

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
      if (!(await claimWebhookEvent(tx, eventId))) return 'duplicate';
      if (!isUUID(refundId)) return 'no refund to fail';
      return this.refunds.markFailed(tx, refundId);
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
