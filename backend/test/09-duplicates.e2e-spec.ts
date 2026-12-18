import { randomUUID } from 'node:crypto';
import { Ctx, startApp } from './kit/app';

describe('09 duplicate orders and payments', () => {
  let t: Ctx;
  let variantId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(5);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function checkoutTwice(concurrently: boolean) {
    const body = {
      cartId: await t.api.cartWith(variantId),
      email: 'buyer@test.local',
      deliveryMethod: 'COURIER',
      address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
    };
    const headers = { 'idempotency-key': randomUUID() };
    const send = () =>
      t.api.request<{ id: string }>('POST', '/orders', { body, headers });
    return concurrently
      ? Promise.all([send(), send()])
      : [await send(), await send()];
  }

  it.each([
    ['one after another', false],
    ['at the same time', true],
  ])(
    'creates one order for the same key sent %s',
    async (_name, concurrently) => {
      const results = await checkoutTwice(concurrently);

      expect(results.map((r) => r.status).every((s) => s < 500)).toBe(true);
      const ids = new Set(
        results.filter((r) => r.status < 300).map((r) => r.body.id),
      );
      expect(ids.size).toBe(1);
      expect(await t.db.ordersCount()).toBe(1);
      expect(await t.db.stockOf(variantId)).toBe(4);
    },
  );

  it('keeps one active payment when two tabs press Pay at the same time', async () => {
    const orderId = await t.api.placeOrder(variantId);
    const results = await Promise.all(
      [1, 2].map(() =>
        t.api.request(
          'POST',
          `/orders/${orderId}/payments?token=${t.api.tokenOf(orderId)}`,
          { body: {} },
        ),
      ),
    );

    expect(results.some((r) => r.status < 300)).toBe(true);
    expect(results.every((r) => r.status < 300 || r.status === 409)).toBe(true);
    expect(await t.db.activePaymentsCount(orderId)).toBe(1);
  });

  it('refunds a late success of an earlier payment when the order is already paid', async () => {
    const orderId = await t.api.placeOrder(variantId);
    const first = await t.api.startPayment(orderId);
    await t.api.webhook('payment.failed', first);
    await t.jobs.drain();

    const second = await t.api.startPayment(orderId);
    expect(second).not.toBe(first);
    t.gateway.statuses.set(second, 'SUCCEEDED');
    await t.api.webhook('payment.succeeded', second);
    await t.jobs.drain();

    t.gateway.statuses.set(first, 'SUCCEEDED');
    expect(
      (await t.api.webhook('payment.succeeded', first)).status,
    ).toBeLessThan(300);
    await t.jobs.drain();

    expect(await t.db.orderStatus(orderId)).toBe('PAID');
    expect([...t.gateway.refunds.values()]).toEqual([
      { providerId: first, amount: await t.db.orderTotal(orderId) },
    ]);
  });
});
