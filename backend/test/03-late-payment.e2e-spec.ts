import { Ctx, startApp } from './kit/app';

describe('03 payment after expiry', () => {
  let t: Ctx;
  let variantId: string;
  let orderId: string;
  let paymentId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(1);
    orderId = await t.api.placeOrder(variantId);
    paymentId = await t.api.startPayment(orderId);
    await t.db.makeReservationOverdue(orderId);
    await t.jobs.expireOrders();
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function paymentArrives() {
    t.gateway.statuses.set(paymentId, 'SUCCEEDED');
    expect(
      (await t.api.webhook('payment.succeeded', paymentId)).status,
    ).toBeLessThan(300);
    await t.jobs.drain();
  }

  it('marks the order PAID and reserves again when stock is available', async () => {
    await paymentArrives();

    expect(await t.db.orderStatus(orderId)).toBe('PAID');
    expect(await t.db.stockOf(variantId)).toBe(0);
    expect(t.gateway.refunds.size).toBe(0);
    expect(t.mailer.count('PAYMENT_RECEIVED', orderId)).toBe(1);
  });

  it('refunds in full when someone else bought the last unit', async () => {
    await t.api.placeOrder(variantId);
    await paymentArrives();

    expect(await t.db.orderStatus(orderId)).not.toBe('PAID');
    expect(await t.db.stockOf(variantId)).toBe(0);
    expect([...t.gateway.refunds.values()]).toEqual([
      { providerId: paymentId, amount: await t.db.orderTotal(orderId) },
    ]);
    expect(t.mailer.count('REFUNDED', orderId)).toBe(1);
  });
});
