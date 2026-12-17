import { Ctx, startApp } from './kit/app';

type Cart = {
  id: string;
  subtotal: number;
  discount: number;
  total: number;
  items: { quantity: number; priceChanged: boolean }[];
  promocode: { valid: boolean; error?: { code: string } } | null;
};

describe('10 auth, catalog, cart, promocodes', () => {
  let t: Ctx;
  let variantId: string;

  const creds = { email: 'anna@test.local', password: 'Str0ng-password!' };

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(5, 10000);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function loginCustomer(cartId?: string) {
    const res = await t.api.request<{ accessToken: string }>(
      'POST',
      '/auth/login',
      { body: { ...creds, cartId } },
    );
    expect(res.status).toBe(200);
    return { authorization: `Bearer ${res.body.accessToken}` };
  }

  const register = () =>
    t.api.request('POST', '/auth/register', { body: creds });

  describe('auth', () => {
    it('rejects a wrong password', async () => {
      await register();
      const res = await t.api.request('POST', '/auth/login', {
        body: { ...creds, password: 'wrong-password' },
      });

      expect(res.status).toBe(401);
      expect(res.body.code).toBe('INVALID_CREDENTIALS');
    });

    it('returns the current user for a valid token', async () => {
      await register();
      const res = await t.api.request('GET', '/auth/me', {
        headers: await loginCustomer(),
      });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ email: creds.email, role: 'CUSTOMER' });
    });

    it('requires a token for admin routes', async () => {
      const res = await t.api.request('POST', '/admin/products', { body: {} });

      expect(res.status).toBe(401);
    });

    it('forbids admin routes for a customer', async () => {
      await register();
      const res = await t.api.request('POST', '/admin/products', {
        body: {},
        headers: await loginCustomer(),
      });

      expect(res.status).toBe(403);
    });
  });

  describe('catalog', () => {
    it.each(['newest', 'name', 'price_asc', 'price_desc'])(
      'lists products sorted by %s',
      async (sort) => {
        await t.api.createVariant(3, 500);
        const res = await t.api.request<{ items: unknown[]; total: number }>(
          'GET',
          `/products?sort=${sort}`,
        );

        expect(res.status).toBe(200);
        expect(res.body.total).toBe(2);
        expect(res.body.items).toHaveLength(2);
      },
    );

    it('orders by the cheapest variant', async () => {
      await t.api.createVariant(3, 500);
      const res = await t.api.request<{
        items: { variants: { price: number }[] }[];
      }>('GET', '/products?sort=price_asc');

      expect(res.body.items.map((p) => p.variants[0].price)).toEqual([
        500, 10000,
      ]);
    });

    it('filters by price', async () => {
      await t.api.createVariant(3, 500);
      const res = await t.api.request<{ total: number }>(
        'GET',
        '/products?maxPrice=1000',
      );

      expect(res.body.total).toBe(1);
    });

    it('filters by attributes', async () => {
      await t.api.request('POST', '/admin/products', {
        admin: true,
        body: {
          name: 'Shirt',
          description: 'x',
          category: 'clothes',
          variants: [
            {
              sku: 'red-1',
              price: 100,
              stock: 1,
              attributes: { color: 'red' },
            },
          ],
        },
      });
      const res = await t.api.request<{ items: { name: string }[] }>(
        'GET',
        '/products?attributes[color]=red',
      );

      expect(res.body.items.map((p) => p.name)).toEqual(['Shirt']);
    });
  });

  describe('cart', () => {
    it('recalculates with the current price and flags the change', async () => {
      const cartId = await t.api.cartWith(variantId);
      const products = await t.api.request<{
        items: { variants: { id: string }[] }[];
      }>('GET', '/products');
      await t.api.request(
        'PATCH',
        `/admin/variants/${products.body.items[0].variants[0].id}`,
        { admin: true, body: { price: 12000 } },
      );

      const before = await t.api.request<Cart>('GET', `/carts/${cartId}`);
      expect(before.body.total).toBe(12000);
      expect(before.body.items[0].priceChanged).toBe(true);

      const after = await t.api.request<Cart>(
        'POST',
        `/carts/${cartId}/accept-prices`,
        { body: {} },
      );
      expect(after.body.items[0].priceChanged).toBe(false);
    });

    it('does not allow more than the stock, even in several steps', async () => {
      const cartId = await t.api.cartWith(variantId);
      const res = await t.api.request('POST', `/carts/${cartId}/items`, {
        body: { variantId, quantity: 5 },
      });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('OUT_OF_STOCK');
      const cart = await t.api.request<Cart>('GET', `/carts/${cartId}`);
      expect(cart.body.items[0].quantity).toBe(1);
    });

    it('merges the guest cart into the account cart on login', async () => {
      await register();
      const headers = await loginCustomer();
      const own = await t.api.request<Cart>('POST', '/carts', {
        body: {},
        headers,
      });
      await t.api.request('POST', `/carts/${own.body.id}/items`, {
        body: { variantId, quantity: 3 },
        headers,
      });
      const guest = await t.api.request<Cart>('POST', '/carts', { body: {} });
      await t.api.request('POST', `/carts/${guest.body.id}/items`, {
        body: { variantId, quantity: 4 },
      });

      await loginCustomer(guest.body.id);

      const merged = await t.api.request<Cart>('GET', `/carts/${own.body.id}`, {
        headers,
      });
      expect(merged.body.items.map((i) => i.quantity)).toEqual([5]);
      expect(
        (await t.api.request('GET', `/carts/${guest.body.id}`)).status,
      ).toBe(404);
    });

    it('hides an account cart from other people', async () => {
      await register();
      const own = await t.api.request<Cart>('POST', '/carts', {
        body: {},
        headers: await loginCustomer(),
      });
      const res = await t.api.request('GET', `/carts/${own.body.id}`);

      expect(res.status).toBe(403);
    });
  });

  describe('promocodes', () => {
    const create = (overrides: object) =>
      t.api.request('POST', '/admin/promocodes', {
        admin: true,
        body: {
          code: 'SALE',
          type: 'PERCENT',
          value: 15,
          minOrderAmount: 0,
          startsAt: new Date(Date.now() - 86_400_000).toISOString(),
          endsAt: new Date(Date.now() + 86_400_000).toISOString(),
          totalLimit: 10,
          perCustomerLimit: 1,
          ...overrides,
        },
      });
    const apply = async (code = 'SALE') =>
      t.api.request<Cart & { code?: string }>(
        'POST',
        `/carts/${await t.api.cartWith(variantId)}/promocode`,
        { body: { code } },
      );

    it('applies a percent discount', async () => {
      expect((await create({})).status).toBe(201);
      const res = await apply();

      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        subtotal: 10000,
        discount: 1500,
        total: 8500,
      });
    });

    it.each<[string, object, string]>([
      [
        'expired',
        {
          startsAt: new Date(Date.now() - 2 * 86_400_000).toISOString(),
          endsAt: new Date(Date.now() - 86_400_000).toISOString(),
        },
        'PROMOCODE_INACTIVE',
      ],
      ['below the minimum', { minOrderAmount: 999999 }, 'PROMOCODE_MIN_AMOUNT'],
      ['used up', { totalLimit: 0 }, 'PROMOCODE_LIMIT_REACHED'],
    ])('is refused when %s', async (_name, overrides, code) => {
      expect((await create(overrides)).status).toBe(201);
      const res = await apply();

      expect(res.status).toBe(409);
      expect(res.body.code).toBe(code);
    });

    it('is refused for a category it does not cover', async () => {
      await t.api.request('POST', '/admin/products', {
        admin: true,
        body: {
          name: 'Book',
          description: 'x',
          category: 'books',
          variants: [{ sku: 'book-1', price: 100, stock: 1 }],
        },
      });
      expect((await create({ categories: ['books'] })).status).toBe(201);
      const res = await apply();

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PROMOCODE_NOT_APPLICABLE');
    });

    it('rejects a percent above 100', async () => {
      expect((await create({ value: 150 })).status).toBe(400);
    });
  });
});
