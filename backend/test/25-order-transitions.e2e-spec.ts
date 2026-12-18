import { Ctx, startApp } from './kit/app';

describe('25 order transitions in the database', () => {
  let t: Ctx;

  beforeAll(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterAll(async () => {
    await t?.app.close();
    await t?.db.close();
  });

  it('rejects reviving a cancelled order even with direct SQL', async () => {
    const orderId = await t.api.placeOrder(await t.api.createVariant(3));
    const cancel = await t.api.request(
      'POST',
      `/orders/${orderId}/cancel?token=${t.api.tokenOf(orderId)}`,
    );
    expect(cancel.status).toBe(200);

    expect(await t.db.forceStatus(orderId, 'PAID')).toBe('23514');
    expect(await t.db.orderStatus(orderId)).toBe('CANCELLED');
  });

  it('rejects shipping an order that was never paid', async () => {
    const orderId = await t.api.placeOrder(await t.api.createVariant(3));
    expect(await t.db.forceStatus(orderId, 'SHIPPED')).toBe('23514');
  });

  it('allows a legal transition', async () => {
    const orderId = await t.api.placeOrder(await t.api.createVariant(3));
    expect(await t.db.forceStatus(orderId, 'EXPIRED')).toBe('updated');
  });
});
