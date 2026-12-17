import { randomUUID } from 'node:crypto';
import { Ctx, startApp } from './kit/app';

describe('04 webhooks', () => {
  let t: Ctx;
  let orderId: string;
  let paymentId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    orderId = await t.api.placeOrder(await t.api.createVariant(5));
    paymentId = await t.api.startPayment(orderId);
    t.gateway.statuses.set(paymentId, 'SUCCEEDED');
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function expectPaidWithOneEmail() {
    await t.jobs.drain();
    expect(await t.db.orderStatus(orderId)).toBe('PAID');
    expect(t.mailer.count('PAYMENT_RECEIVED', orderId)).toBe(1);
  }

  it('ignores sequential duplicates', async () => {
    const eventId = randomUUID();
    await t.api.webhook('payment.succeeded', paymentId, { eventId });
    await t.jobs.drain();
    const again = await t.api.webhook('payment.succeeded', paymentId, {
      eventId,
    });

    expect(again.status).toBeLessThan(300);
    await expectPaidWithOneEmail();
  });

  it('ignores concurrent duplicates', async () => {
    const eventId = randomUUID();
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        t.api.webhook('payment.succeeded', paymentId, { eventId }),
      ),
    );

    expect(results.filter((r) => r.status >= 300)).toEqual([]);
    await expectPaidWithOneEmail();
  });

  it('keeps PAID when payment.failed arrives after payment.succeeded', async () => {
    await t.api.webhook('payment.succeeded', paymentId);
    await t.jobs.drain();
    await t.api.webhook('payment.failed', paymentId);

    await expectPaidWithOneEmail();
  });

  it('becomes PAID when payment.failed is delivered first', async () => {
    await t.api.webhook('payment.failed', paymentId);
    await t.jobs.drain();
    await t.api.webhook('payment.succeeded', paymentId);

    await expectPaidWithOneEmail();
  });

  it('rejects a wrong signature, changes nothing, but logs the request', async () => {
    const res = await t.api.webhook('payment.succeeded', paymentId, {
      secret: 'wrong',
    });
    await t.jobs.drain();

    expect(res.status).toBe(401);
    expect(await t.db.orderStatus(orderId)).toBe('PENDING_PAYMENT');
    expect(t.mailer.count('PAYMENT_RECEIVED', orderId)).toBe(0);
    expect(await t.db.webhookLogCount()).toBe(1);
  });

  it('recovers a lost webhook through reconciliation', async () => {
    await t.jobs.reconcilePayments();

    await expectPaidWithOneEmail();
  });

  it('does not send a second email when the webhook arrives after reconciliation', async () => {
    await t.jobs.reconcilePayments();
    await t.jobs.drain();
    await t.api.webhook('payment.succeeded', paymentId);

    await expectPaidWithOneEmail();
  });
});
