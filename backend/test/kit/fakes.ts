import { Mailer, MailType } from '../../src/infra/mail/mailer';
import {
  PaymentGateway,
  ProviderPaymentStatus,
} from '../../src/infra/payments/payment-gateway';

export class FakeGateway implements PaymentGateway {
  down = false;
  statusDelayMs = 0;
  statusChecks = 0;
  statusChecksInFlight = 0;
  maxStatusChecksInFlight = 0;
  statuses = new Map<string, ProviderPaymentStatus>();
  refunds = new Map<string, { providerId: string; amount: number }>();
  private payments = new Map<string, string>();

  private assertUp() {
    if (this.down) throw new Error('payment provider: 500');
  }

  createPayment(input: {
    orderId: string;
    amount: number;
    idempotencyKey: string;
  }) {
    this.assertUp();
    const providerId =
      this.payments.get(input.idempotencyKey) ??
      `pay_${this.payments.size + 1}`;
    this.payments.set(input.idempotencyKey, providerId);
    if (!this.statuses.has(providerId))
      this.statuses.set(providerId, 'PENDING');
    return Promise.resolve({
      providerId,
      paymentUrl: `http://fake/${providerId}`,
    });
  }

  async getPaymentStatus(providerId: string) {
    this.assertUp();
    this.statusChecks++;
    this.statusChecksInFlight++;
    this.maxStatusChecksInFlight = Math.max(
      this.maxStatusChecksInFlight,
      this.statusChecksInFlight,
    );
    if (this.statusDelayMs)
      await new Promise((resolve) => setTimeout(resolve, this.statusDelayMs));
    this.statusChecksInFlight--;
    return this.statuses.get(providerId) ?? 'PENDING';
  }

  createRefund(input: {
    providerId: string;
    amount: number;
    idempotencyKey: string;
  }) {
    this.assertUp();
    this.refunds.set(input.idempotencyKey, {
      providerId: input.providerId,
      amount: input.amount,
    });
    return Promise.resolve({ providerRefundId: `ref_${input.idempotencyKey}` });
  }
}

export class FakeMailer implements Mailer {
  sent: { type: MailType; to: string; orderId: string }[] = [];

  send(mail: { type: MailType; to: string; orderId: string }) {
    this.sent.push(mail);
    return Promise.resolve();
  }

  count(type: MailType, orderId: string) {
    return this.sent.filter((m) => m.type === type && m.orderId === orderId)
      .length;
  }
}
