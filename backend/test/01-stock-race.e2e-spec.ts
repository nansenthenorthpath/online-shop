import { Ctx, startApp } from './kit/app';

describe('01 stock race', () => {
  let t: Ctx;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  it('sells exactly 100 units to 300 concurrent checkouts', async () => {
    const variantId = await t.api.createVariant(100);
    const carts: string[] = [];
    for (let i = 0; i < 300; i++) carts.push(await t.api.cartWith(variantId));

    const results = await Promise.all(carts.map((id) => t.api.checkout(id)));

    const created = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status !== 201);

    expect(created).toHaveLength(100);
    expect(rejected.map((r) => [r.status, r.body.code])).toEqual(
      Array(200).fill([409, 'OUT_OF_STOCK']),
    );
    expect(await t.db.stockOf(variantId)).toBe(0);
    expect(await t.db.ordersCount()).toBe(100);
    expect(await t.db.distinctOrderNumbers()).toBe(100);
  }, 120_000);
});
