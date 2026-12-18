import { Ctx, startApp } from './kit/app';

describe('17 payment access', () => {
  let t: Ctx;
  let orderId: string;
  let token: string;

  beforeAll(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    const variantId = await t.api.createVariant(10);
    const cart = await t.api.cartWith(variantId);
    const order = await t.api.checkout(cart);
    orderId = order.body.id;
    token = (order.body as { accessToken: string }).accessToken;
  });
  afterAll(async () => {
    await t?.app.close();
    await t?.db.close();
  });

  const pay = (query = '', headers: Record<string, string> = {}) =>
    t.api.request('POST', `/orders/${orderId}/payments${query}`, {
      body: {},
      headers,
    });

  it('does not let a stranger who only knows the order id start a payment', async () => {
    expect((await pay()).status).toBe(404);
    expect((await pay('?token=wrong')).status).toBe(404);
  });

  it('answers like a missing order, so the id is not confirmed', async () => {
    const stranger = await pay();
    const missing = await t.api.request(
      'POST',
      '/orders/00000000-0000-4000-8000-000000000000/payments',
      { body: {} },
    );
    expect(stranger.status).toBe(missing.status);
  });

  it('creates nothing when access is refused', async () => {
    await pay();
    expect(await t.db.paymentsCount(orderId)).toBe(0);
  });

  it('lets the buyer start a payment with the link token', async () => {
    expect((await pay(`?token=${token}`)).status).toBe(201);
  });
});
