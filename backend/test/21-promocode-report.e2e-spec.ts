import { Ctx, startApp } from './kit/app';

type Row = { code: string; uses: number; discounts: number; revenue: number };

describe('21 promocode report', () => {
  let t: Ctx;
  let variantId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(20);
    await t.api.createPromocode('REPORT', 100, 5);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function paidOrder() {
    const order = await t.api.checkout(
      await t.api.cartWith(variantId, 'REPORT'),
    );
    const paymentId = await t.api.startPayment(order.body.id);
    t.gateway.statuses.set(paymentId, 'SUCCEEDED');
    await t.api.webhook('payment.succeeded', paymentId);
    return order.body.id;
  }

  async function row() {
    const to = new Date(Date.now() + 60_000).toISOString();
    const res = await t.api.request<Row[]>(
      'GET',
      `/admin/reports/promocodes?to=${to}`,
      { admin: true },
    );
    expect(res.status).toBe(200);
    return res.body.find((r) => r.code === 'REPORT')!;
  }

  it('counts revenue of a paid order', async () => {
    const id = await paidOrder();
    const total = await t.db.orderTotal(id);

    expect(await row()).toMatchObject({ uses: 1, revenue: total });
  });

  it('subtracts a partial refund from the revenue', async () => {
    const id = await paidOrder();
    const total = await t.db.orderTotal(id);
    expect((await t.api.refund(id, 1000)).status).toBe(201);

    expect(await row()).toMatchObject({ uses: 1, revenue: total - 1000 });
  });

  it('does not count an order that was cancelled after payment', async () => {
    const id = await paidOrder();
    const cancel = await t.api.request('POST', `/manager/orders/${id}/cancel`, {
      admin: true,
      body: {},
    });
    expect(cancel.status).toBe(200);

    expect(await row()).toMatchObject({ uses: 0, revenue: 0 });
  });
});
