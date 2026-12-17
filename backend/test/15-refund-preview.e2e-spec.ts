import { Ctx, startApp } from './kit/app';

type OrderView = {
  items: {
    id: string;
    quantity: number;
    refundedQuantity: number;
    restockedQuantity: number;
  }[];
};

describe('15 refund preview', () => {
  let t: Ctx;
  let orderId: string;
  let path: string;
  let lineId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    const variantId = await t.api.createVariant(10, 10000);
    await t.api.request('POST', '/admin/promocodes', {
      admin: true,
      body: {
        code: 'ODD',
        type: 'FIXED',
        value: 1000,
        minOrderAmount: 0,
        startsAt: '2020-01-01',
        endsAt: '2099-01-01',
        totalLimit: 5,
        perCustomerLimit: 1,
      },
    });
    const cart = await t.api.request<{ id: string }>('POST', '/carts', {
      body: {},
    });
    await t.api.request('POST', `/carts/${cart.body.id}/items`, {
      body: { variantId, quantity: 3 },
    });
    await t.api.request('POST', `/carts/${cart.body.id}/promocode`, {
      body: { code: 'ODD' },
    });
    const order = await t.api.request<{ id: string }>('POST', '/orders', {
      body: {
        cartId: cart.body.id,
        email: 'odd@test.local',
        deliveryMethod: 'PICKUP',
        address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
      },
    });
    orderId = order.body.id;
    await t.api.webhook('payment.succeeded', await t.api.startPayment(orderId));
    path = `/manager/orders/${orderId}`;
    lineId = (await view()).items[0].id;
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  const view = async () =>
    (await t.api.request<OrderView>('GET', path, { admin: true })).body;
  const items = (quantity: number, restock = false) => [
    { orderItemId: lineId, quantity, restock },
  ];
  const quote = (quantity: number) =>
    t.api.request<{ amount: number }>('POST', `${path}/refunds/quote`, {
      admin: true,
      body: { items: items(quantity) },
    });
  const refund = (quantity: number, restock = false) =>
    t.api.request<{ amount: number }>('POST', `${path}/refunds`, {
      admin: true,
      body: { reason: 'test', items: items(quantity, restock) },
    });

  it('quotes exactly what the refund will take, down to the last kopeck', async () => {
    for (const quantity of [1, 1, 1]) {
      const quoted = await quote(quantity);
      const made = await refund(quantity);
      expect(quoted.status).toBe(200);
      expect(made.status).toBe(201);
      expect(quoted.body.amount).toBe(made.body.amount);
    }
  });

  it('gives the remainder to the last unit', async () => {
    expect((await quote(1)).body.amount).toBe(9666);
    await refund(2);
    expect((await quote(1)).body.amount).toBe(9667);
  });

  it('writes nothing', async () => {
    await quote(3);
    expect((await view()).items[0].refundedQuantity).toBe(0);
  });

  it('refuses to quote more units than are left', async () => {
    await refund(2);
    expect((await quote(2)).status).toBe(409);
  });

  it('tells the manager how many units are refunded and restocked', async () => {
    await refund(1, true);
    await refund(1);
    expect((await view()).items[0]).toMatchObject({
      quantity: 3,
      refundedQuantity: 2,
      restockedQuantity: 1,
    });
  });

  it('is closed to anonymous callers', async () => {
    const res = await t.api.request('POST', `${path}/refunds/quote`, {
      body: { items: items(1) },
    });
    expect(res.status).toBe(401);
  });
});
