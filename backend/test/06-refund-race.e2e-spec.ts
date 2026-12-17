import { Ctx, startApp } from './kit/app';

describe('06 refunds', () => {
  let t: Ctx;
  let orderId: string;
  let total: number;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    orderId = await t.api.placeOrder(await t.api.createVariant(5));
    const paymentId = await t.api.startPayment(orderId);
    t.gateway.statuses.set(paymentId, 'SUCCEEDED');
    await t.api.webhook('payment.succeeded', paymentId);
    await t.jobs.drain();
    expect(await t.db.orderStatus(orderId)).toBe('PAID');
    total = await t.db.orderTotal(orderId);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  it('lets only one of two concurrent partial refunds through when both do not fit', async () => {
    const amount = Math.floor(total * 0.6);
    const results = await Promise.all([
      t.api.refund(orderId, amount),
      t.api.refund(orderId, amount),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)?.body.code).toBe(
      'REFUND_EXCEEDS_PAID',
    );
    expect(await t.db.refundedSum(orderId)).toBe(amount);
  });

  it('performs a refund exactly once after the provider comes back', async () => {
    t.gateway.down = true;
    expect((await t.api.refund(orderId, 1000)).status).toBe(201);
    await t.jobs.drain().catch(() => undefined);
    expect(t.gateway.refunds.size).toBe(0);

    t.gateway.down = false;
    await t.jobs.drain();
    await t.jobs.drain();

    expect(t.gateway.refunds.size).toBe(1);
  });
});
