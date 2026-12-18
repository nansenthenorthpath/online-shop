import { Ctx, startApp } from './kit/app';

describe('22 extreme input', () => {
  let t: Ctx;

  beforeAll(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterAll(async () => {
    await t?.app.close();
    await t?.db.close();
  });

  const product = (
    over: Record<string, unknown> = {},
    variant: Record<string, unknown> = {},
  ) =>
    t.api.request<{ variants: { id: string }[] }>('POST', '/admin/products', {
      admin: true,
      body: {
        name: 'P',
        description: 'd',
        category: 'c',
        variants: [
          {
            sku: Math.random().toString(36),
            price: 100,
            stock: 5,
            attributes: {},
            ...variant,
          },
        ],
        ...over,
      },
    });

  it.each([
    ['name', { name: 'a\u0000b' }, {}],
    ['description', { description: 'a\u0000b' }, {}],
    ['sku', {}, { sku: 'a\u0000b' }],
  ])(
    'rejects a NUL character in the %s with 400, not 500',
    async (_f, p, v) => {
      const res = await product(p, v);
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    },
  );

  it('rejects a NUL character in a search query', async () => {
    const res = await t.api.request(
      'GET',
      `/products?search=${encodeURIComponent('a\u0000b')}`,
    );
    expect(res.status).toBe(400);
  });

  it('answers 400 when an order total does not fit into a number the database can store', async () => {
    const variant = (await product({}, { price: 2_000_000_000, stock: 100 }))
      .body.variants[0].id;
    const cart = await t.api.request<{ id: string }>('POST', '/carts', {
      body: {},
    });
    await t.api.request('POST', `/carts/${cart.body.id}/items`, {
      body: { variantId: variant, quantity: 3 },
    });

    const res = await t.api.checkout(cart.body.id);

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALUE_OUT_OF_RANGE');
    expect(await t.db.stockOf(variant)).toBe(100);
  });
});
