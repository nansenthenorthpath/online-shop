import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentGateway, ProviderPaymentStatus } from './payment-gateway';
import { ProviderError } from './provider-error';

@Injectable()
export class HttpPaymentGateway implements PaymentGateway {
  private readonly baseUrl: string;

  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.baseUrl = config.getOrThrow<string>('PAYMENT_API_URL');
  }

  createPayment(input: {
    orderId: string;
    amount: number;
    idempotencyKey: string;
  }) {
    return this.call<{ providerId: string; paymentUrl: string }>(
      'payment.create',
      'POST',
      '/payments',
      input.idempotencyKey,
      { orderId: input.orderId, amount: input.amount },
    );
  }

  async getPaymentStatus(providerId: string) {
    const { status } = await this.call<{ status: ProviderPaymentStatus }>(
      'payment.status',
      'GET',
      `/payments/${encodeURIComponent(providerId)}`,
    );
    return status;
  }

  createRefund(input: {
    providerId: string;
    amount: number;
    idempotencyKey: string;
  }) {
    return this.call<{ providerRefundId: string }>(
      'refund.create',
      'POST',
      '/refunds',
      input.idempotencyKey,
      { paymentId: input.providerId, amount: input.amount },
    );
  }

  private async call<T>(
    type: string,
    method: string,
    path: string,
    idempotencyKey?: string,
    body?: Prisma.InputJsonObject,
  ): Promise<T> {
    const request = { method, path, idempotencyKey, ...body };
    try {
      const res = await fetch(this.baseUrl + path, {
        method,
        signal: AbortSignal.timeout(5000),
        headers: {
          'content-type': 'application/json',
          ...(idempotencyKey && { 'idempotency-key': idempotencyKey }),
        },
        body: body && JSON.stringify(body),
      });
      if (!res.ok) throw new ProviderError(res.status, `HTTP ${res.status}`);
      const data = (await res.json()) as T;
      await this.log(type, request, String(res.status));
      return data;
    } catch (error) {
      await this.log(type, request, `error: ${String(error)}`);
      throw error;
    }
  }

  private async log(
    type: string,
    body: Prisma.InputJsonObject,
    result: string,
  ) {
    await this.prisma.paymentRequestLog
      .create({ data: { type, body, result } })
      .catch(() => undefined);
  }
}
