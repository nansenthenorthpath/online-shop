import { Ctx, startApp } from './kit/app';

describe('08 calculations through the API', () => {
  let t: Ctx;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  describe('quantity', () => {
    it.each([0, -1, -100, 1.5, '2; DROP TABLE orders', null, 1e20])(
      'rejects %p',
      async (quantity) => {
        const variantId = await t.api.createVariant(5);
        const cart = await t.api.request<{ id: string }>('POST', '/carts', {
          body: {},
        });
        const res = await t.api.request(
          'POST',
          `/carts/${cart.body.id}/items`,
          {
            body: { variantId, quantity },
          },
        );

        expect(res.status).toBe(400);
        expect(await t.db.stockOf(variantId)).toBe(5);
      },
    );
  });

  describe('admin input', () => {
    it.each([
      ['negative price', { price: -1, stock: 5 }],
      ['fractional price', { price: 99.99, stock: 5 }],
      ['negative stock', { price: 1000, stock: -5 }],
      ['fractional stock', { price: 1000, stock: 2.5 }],
    ])('rejects %s', async (_name, values) => {
      const res = await t.api.request('POST', '/admin/products', {
        admin: true,
        body: {
          name: 'Bad',
          description: 'bad',
          category: 'test',
          variants: [{ sku: 'bad-1', attributes: {}, ...values }],
        },
      });

      expect(res.status).toBe(400);
    });
  });

  describe('order amounts', () => {
    it.each([1, 999, 3333, 9999, 123457])(
      'lines + delivery equal the total to the kopeck at price %i',
      async (price) => {
        const orderId = await t.api.placeOrder(
          await t.api.createVariant(5, price),
        );
        const a = await t.db.orderAmounts(orderId);

        expect(a.items + a.delivery).toBe(a.total);
      },
    );

    it('still adds up with a promocode', async () => {
      await t.api.createPromocode('MINUS10', 5);
      const cartId = await t.api.cartWith(
        await t.api.createVariant(5, 3333),
        'MINUS10',
      );
      const res = await t.api.checkout(cartId);
      expect(res.status).toBe(201);

      const a = await t.db.orderAmounts(res.body.id);
      expect(a.discount).toBe(1000);
      expect(a.items).toBe(2333);
      expect(a.items + a.delivery).toBe(a.total);
    });
  });

  describe('refund amounts', () => {
    let orderId: string;
    let total: number;

    beforeEach(async () => {
      orderId = await t.api.placeOrder(await t.api.createVariant(5, 9999));
      const paymentId = await t.api.startPayment(orderId);
      t.gateway.statuses.set(paymentId, 'SUCCEEDED');
      await t.api.webhook('payment.succeeded', paymentId);
      await t.jobs.drain();
      total = await t.db.orderTotal(orderId);
    });

    it.each([0, -1, 10.5, null, '100'])('rejects amount %p', async (amount) => {
      const res = await t.api.request(
        'POST',
        `/manager/orders/${orderId}/refunds`,
        {
          admin: true,
          body: { amount, reason: 'test' },
        },
      );

      expect(res.status).toBe(400);
      expect(await t.db.refundedSum(orderId)).toBe(0);
    });

    it('rejects one kopeck more than was paid', async () => {
      const res = await t.api.refund(orderId, total + 1);

      expect(res.status).toBe(409);
      expect(await t.db.refundedSum(orderId)).toBe(0);
    });

    it('allows partial refunds up to the exact total and not a kopeck more', async () => {
      const first = Math.floor(total / 3);
      expect((await t.api.refund(orderId, first)).status).toBe(201);
      expect((await t.api.refund(orderId, first)).status).toBe(201);
      expect((await t.api.refund(orderId, total - 2 * first)).status).toBe(201);
      expect((await t.api.refund(orderId, 1)).status).toBe(409);

      expect(await t.db.refundedSum(orderId)).toBe(total);
    });
  });
});
