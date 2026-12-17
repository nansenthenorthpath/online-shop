import { createHmac, randomUUID } from 'node:crypto';
import { Ctx, startApp } from './kit/app';

describe('12 audit fixes', () => {
  let t: Ctx;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function order(
    variantId: string,
    quantity: number,
    opts: {
      email?: string;
      headers?: Record<string, string>;
      code?: string;
    } = {},
  ) {
    const { headers } = opts;
    const cart = await t.api.request<{ id: string }>('POST', '/carts', {
      body: {},
      headers,
    });
    const path = `/carts/${cart.body.id}`;
    await t.api.request('POST', `${path}/items`, {
      body: { variantId, quantity },
      headers,
    });
    if (opts.code)
      await t.api.request('POST', `${path}/promocode`, {
        body: { code: opts.code },
        headers,
      });
    return t.api.request<{ id: string }>('POST', '/orders', {
      headers,
      body: {
        cartId: cart.body.id,
        email: opts.email ?? 'buyer@test.local',
        deliveryMethod: 'PICKUP',
        address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
      },
    });
  }

  async function pay(orderId: string) {
    const id = await t.api.startPayment(orderId);
    t.gateway.statuses.set(id, 'SUCCEEDED');
    await t.api.webhook('payment.succeeded', id);
    await t.jobs.drain();
  }

  describe('stock cannot be overwritten from a stale admin form', () => {
    let variantId: string;

    beforeEach(async () => {
      variantId = await t.api.createVariant(5);
      expect((await order(variantId, 5)).status).toBe(201);
    });

    const patch = (body: object) =>
      t.api.request('PATCH', `/admin/variants/${variantId}`, {
        admin: true,
        body,
      });

    it('refuses a stock value without the value it is based on', async () => {
      const res = await patch({ price: 12000, stock: 5 });

      expect(res.status).toBe(400);
      expect(await t.db.stockOf(variantId)).toBe(0);
    });

    it('refuses a stock value based on an outdated one', async () => {
      const res = await patch({ stock: 20, expectedStock: 5 });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('STOCK_CHANGED');
      expect(await t.db.stockOf(variantId)).toBe(0);
    });

    it('accepts a stock value based on the current one', async () => {
      expect((await patch({ stock: 20, expectedStock: 0 })).status).toBe(200);
      expect(await t.db.stockOf(variantId)).toBe(20);
    });

    it('leaves the stock alone when only the price changes', async () => {
      expect((await patch({ price: 12000 })).status).toBe(200);
      expect(await t.db.stockOf(variantId)).toBe(0);
    });
  });
});
