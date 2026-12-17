import { Ctx, startApp } from './kit/app';

describe('05 promocode race', () => {
  let t: Ctx;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  it('gives the discount to exactly 10 of 30 concurrent checkouts', async () => {
    const variantId = await t.api.createVariant(1000);
    await t.api.createPromocode('SALE10', 10);
    const carts: string[] = [];
    for (let i = 0; i < 30; i++)
      carts.push(await t.api.cartWith(variantId, 'SALE10'));

    const results = await Promise.all(carts.map((id) => t.api.checkout(id)));

    const created = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status !== 201);

    expect(created).toHaveLength(10);
    expect(rejected.map((r) => [r.status, r.body.code])).toEqual(
      Array(20).fill([409, 'PROMOCODE_LIMIT_REACHED']),
    );
    expect(await t.db.discountedOrdersCount()).toBe(10);
    expect(await t.db.stockOf(variantId)).toBe(990);
  });
});
