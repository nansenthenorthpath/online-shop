import { Ctx, startApp } from './kit/app';

describe('20 promocode per-customer limit', () => {
  let t: Ctx;
  let variantId: string;
  let promocodeId: string;
  const buyer = 'regular@test.local';

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(50);
    promocodeId = (await t.api.createPromocode('LOYAL', 100, 1)).id;
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  const buy = async () =>
    t.api.checkout(await t.api.cartWith(variantId, 'LOYAL'), buyer);
  const setLimit = (perCustomerLimit: number) =>
    t.api.request('PATCH', `/admin/promocodes/${promocodeId}`, {
      admin: true,
      body: { perCustomerLimit },
    });

  it('stops a customer at the limit', async () => {
    expect((await buy()).status).toBe(201);
    const second = await buy();
    expect(second.status).toBe(409);
    expect(second.body.code).toBe('PROMOCODE_CUSTOMER_LIMIT_REACHED');
  });

  it('lets a customer who already used the code use it again after the admin raises the limit', async () => {
    expect((await buy()).status).toBe(201);
    expect((await setLimit(2)).status).toBe(200);

    expect((await buy()).status).toBe(201);
    expect((await buy()).status).toBe(409);
  });

  it('accepts a lower limit than customers already used and blocks their next use', async () => {
    expect((await setLimit(3)).status).toBe(200);
    expect((await buy()).status).toBe(201);
    expect((await buy()).status).toBe(201);

    expect((await setLimit(1)).status).toBe(200);

    const next = await buy();
    expect(next.status).toBe(409);
    expect(next.body.code).toBe('PROMOCODE_CUSTOMER_LIMIT_REACHED');
  });

  it('gives the discount to exactly the allowed number of concurrent orders of one customer', async () => {
    expect((await setLimit(3)).status).toBe(200);
    const carts = await Promise.all(
      Array.from({ length: 8 }, () => t.api.cartWith(variantId, 'LOYAL')),
    );

    const results = await Promise.all(
      carts.map((c) => t.api.checkout(c, buyer)),
    );

    expect(results.filter((r) => r.status === 201)).toHaveLength(3);
  });
});
