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
  describe('units are put back in stock once', () => {
    let variantId: string;
    let orderId: string;
    let itemId: string;

    beforeEach(async () => {
      variantId = await t.api.createVariant(3);
      orderId = (await order(variantId, 3)).body.id;
      await pay(orderId);
      const view = await t.api.request<{ items: { id: string }[] }>(
        'GET',
        `/manager/orders/${orderId}`,
        { admin: true },
      );
      itemId = view.body.items[0].id;
    });

    const refundUnits = (quantity: number, restock: boolean) =>
      t.api.request('POST', `/manager/orders/${orderId}/refunds`, {
        admin: true,
        body: {
          reason: 'test',
          items: [{ orderItemId: itemId, quantity, restock }],
        },
      });
    const cancel = () =>
      t.api.request('POST', `/manager/orders/${orderId}/cancel`, {
        admin: true,
        body: {},
      });

    it('cancelling skips units a refund already restocked', async () => {
      expect((await refundUnits(1, true)).status).toBe(201);
      expect(await t.db.stockOf(variantId)).toBe(1);

      expect((await cancel()).status).toBe(200);
      expect(await t.db.stockOf(variantId)).toBe(3);
    });

    it('cancelling skips units refunded without a return to stock', async () => {
      expect((await refundUnits(1, false)).status).toBe(201);

      expect((await cancel()).status).toBe(200);
      expect(await t.db.stockOf(variantId)).toBe(2);
    });

    it('a repeated refund cannot restock units a failed refund already restocked', async () => {
      const first = await refundUnits(3, true);
      expect(first.status).toBe(201);
      expect(await t.db.stockOf(variantId)).toBe(3);
      await t.db.failRefund(String(first.body.id), orderId);

      const again = await refundUnits(3, true);
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('ALREADY_RESTOCKED');
      expect((await refundUnits(3, false)).status).toBe(201);
      expect(await t.db.stockOf(variantId)).toBe(3);
    });
  });
  describe('a refund the provider reports as failed can be retried', () => {
    let orderId: string;
    let total: number;

    beforeEach(async () => {
      orderId = (await order(await t.api.createVariant(3), 1)).body.id;
      await pay(orderId);
      total = await t.db.orderTotal(orderId);
    });

    function refundFailed(refundId: string) {
      const raw = JSON.stringify({
        id: randomUUID(),
        type: 'refund.failed',
        refundId,
      });
      const signature = createHmac(
        'sha256',
        process.env.PAYMENT_WEBHOOK_SECRET!,
      )
        .update(raw)
        .digest('hex');
      return t.api.request('POST', '/webhooks/payments', {
        body: raw,
        headers: { 'x-signature': signature },
      });
    }
    const move = (status: string) =>
      t.api.request('POST', `/manager/orders/${orderId}/status`, {
        admin: true,
        body: { status },
      });

    it.each([
      ['PAID', []],
      ['SHIPPED', ['SHIPPED']],
      ['DELIVERED', ['SHIPPED', 'DELIVERED']],
    ])('a full refund of a %s order', async (status, path) => {
      for (const step of path) expect((await move(step)).status).toBe(200);
      const refund = await t.api.refund(orderId, total);
      expect(refund.status).toBe(201);
      expect(await t.db.orderStatus(orderId)).toBe('REFUNDED');
      await t.jobs.drain();

      const hook = await refundFailed((refund.body as { id: string }).id);

      expect(hook.status).toBe(200);
      expect(await t.db.orderStatus(orderId)).toBe(status);
      expect((await t.api.refund(orderId, total)).status).toBe(201);
      expect(await t.db.refundedSum(orderId)).toBe(total);
    });

    it('a failure that arrives while the provider call is still running', async () => {
      const refund = await t.api.refund(orderId, total);
      const id = (refund.body as { id: string }).id;
      t.gateway.createRefund = async (input) => {
        expect((await refundFailed(id)).status).toBe(200);
        t.gateway.refunds.set(input.idempotencyKey, {
          providerId: input.providerId,
          amount: input.amount,
        });
        return { providerRefundId: 'ref_test' };
      };

      await t.jobs.drain();

      expect(await t.db.refundedSum(orderId)).toBe(0);
      expect(t.mailer.count('REFUNDED', orderId)).toBe(0);
    });
  });
  describe('an email that hangs does not block the queue', () => {
    it('delivers the messages behind it and retries it later', async () => {
      const variantId = await t.api.createVariant(10);
      const stuck = (await order(variantId, 1)).body.id;
      const next = (await order(variantId, 1)).body.id;

      let release = () => {};
      const hang = new Promise<void>((resolve) => (release = resolve));
      t.mailer.send = async (mail) => {
        if (mail.orderId === stuck) {
          await hang;
          throw new Error('connection closed');
        }
        t.mailer.sent.push(mail);
      };

      const run = t.jobs.drain().then(
        () => 'finished',
        () => 'threw',
      );
      let timer: NodeJS.Timeout | undefined;
      const outcome = await Promise.race([
        run,
        new Promise<string>((resolve) => {
          timer = setTimeout(() => resolve('still blocked'), 8000);
        }),
      ]);
      clearTimeout(timer);
      release();
      await run;

      expect(outcome).toBe('finished');
      expect(t.mailer.count('ORDER_CREATED', next)).toBe(1);
      expect(t.mailer.count('ORDER_CREATED', stuck)).toBe(0);

      delete (t.mailer as Partial<typeof t.mailer>).send;
      await t.db.expireLeases();
      await t.jobs.drain();
      expect(t.mailer.count('ORDER_CREATED', stuck)).toBe(1);
    }, 30_000);
  });
  describe('the per-customer promocode limit follows the account', () => {
    let variantId: string;
    let headers: Record<string, string>;

    beforeEach(async () => {
      variantId = await t.api.createVariant(10);
      await t.api.createPromocode('ONCE', 100);
      const creds = { email: 'same@test.local', password: randomUUID() };
      await t.api.request('POST', '/auth/register', { body: creds });
      const login = await t.api.request<{ accessToken: string }>(
        'POST',
        '/auth/login',
        { body: creds },
      );
      headers = { authorization: `Bearer ${login.body.accessToken}` };
    });

    const buy = (email: string) =>
      order(variantId, 1, { headers, email, code: 'ONCE' });

    it('does not reset when another email is typed at checkout', async () => {
      expect((await buy('first@test.local')).status).toBe(201);

      for (const email of ['second@test.local', 'third@test.local']) {
        const res = await buy(email);
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('PROMOCODE_CUSTOMER_LIMIT_REACHED');
      }
      expect(await t.db.discountedOrdersCount()).toBe(1);
    });

    it('is given back to the account when the order expires', async () => {
      const first = await buy('first@test.local');
      await t.db.makeReservationOverdue(first.body.id);
      await t.jobs.expireOrders();

      expect((await buy('second@test.local')).status).toBe(201);
    });

    it('is taken from the account again when a late payment revives the order', async () => {
      const first = await buy('first@test.local');
      const paymentId = await t.api.startPayment(first.body.id);
      await t.db.makeReservationOverdue(first.body.id);
      await t.jobs.expireOrders();
      t.gateway.statuses.set(paymentId, 'SUCCEEDED');
      await t.api.webhook('payment.succeeded', paymentId);
      expect(await t.db.orderStatus(first.body.id)).toBe('PAID');

      expect((await buy('second@test.local')).status).toBe(409);
    });
  });
  describe('top products accounts for refunds without items', () => {
    let orderId: string;

    beforeEach(async () => {
      orderId = (await order(await t.api.createVariant(3), 2)).body.id;
      await pay(orderId);
    });

    async function top() {
      const to = new Date(Date.now() + 60_000).toISOString();
      const res = await t.api.request<{ quantity: number; revenue: number }[]>(
        'GET',
        `/admin/reports/top-products?to=${to}`,
        { admin: true },
      );
      expect(res.status).toBe(200);
      return res.body.map(({ quantity, revenue }) => ({ quantity, revenue }));
    }

    it('counts everything when nothing was refunded', async () => {
      expect(await top()).toEqual([{ quantity: 2, revenue: 20000 }]);
    });

    it('takes a partial amount off the revenue and keeps the units', async () => {
      expect((await t.api.refund(orderId, 5000)).status).toBe(201);

      expect(await top()).toEqual([{ quantity: 2, revenue: 15000 }]);
    });

    it('counts nothing after a full refund by amount', async () => {
      expect((await t.api.refund(orderId, 20000)).status).toBe(201);

      expect(await top()).toEqual([{ quantity: 0, revenue: 0 }]);
    });

    it('counts nothing after one unit is refunded and then the rest by amount', async () => {
      const view = await t.api.request<{ items: { id: string }[] }>(
        'GET',
        `/manager/orders/${orderId}`,
        { admin: true },
      );
      const units = await t.api.request(
        'POST',
        `/manager/orders/${orderId}/refunds`,
        {
          admin: true,
          body: {
            reason: 'test',
            items: [{ orderItemId: view.body.items[0].id, quantity: 1 }],
          },
        },
      );
      expect(units.status).toBe(201);
      expect((await t.api.refund(orderId, 10000)).status).toBe(201);

      expect(await top()).toEqual([{ quantity: 0, revenue: 0 }]);
    });
  });
});
