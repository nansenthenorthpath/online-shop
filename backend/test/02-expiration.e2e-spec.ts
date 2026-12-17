import { Ctx, startApp } from './kit/app';

describe('02 reservation expiry', () => {
  let t: Ctx;
  let variantId: string;
  let orderId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(1);
    orderId = await t.api.placeOrder(variantId);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  it('keeps the reservation before the deadline', async () => {
    await t.jobs.expireOrders();

    expect(await t.db.orderStatus(orderId)).toBe('PENDING_PAYMENT');
    expect(await t.db.stockOf(variantId)).toBe(0);
  });

  it('expires the order and releases the stock after the deadline', async () => {
    await t.db.makeReservationOverdue(orderId);
    await t.jobs.expireOrders();
    await t.jobs.drain();

    expect(await t.db.orderStatus(orderId)).toBe('EXPIRED');
    expect(await t.db.stockOf(variantId)).toBe(1);
    expect(t.mailer.count('ORDER_EXPIRED', orderId)).toBe(1);
  });

  it('releases the stock once when two sweeps run at the same time', async () => {
    await t.db.makeReservationOverdue(orderId);
    await Promise.all([t.jobs.expireOrders(), t.jobs.expireOrders()]);

    expect(await t.db.stockOf(variantId)).toBe(1);
  });
});
