import { createHmac, randomUUID } from 'node:crypto';
import { Ctx, startApp } from './kit/app';

const SQL_PAYLOADS = [
  `' OR '1'='1`,
  `'; DROP TABLE users; --`,
  `1; TRUNCATE orders CASCADE; --`,
  `' UNION SELECT null, null, null --`,
  `1' AND pg_sleep(5) --`,
  `\\'; DELETE FROM variants; --`,
];

describe('07 injection', () => {
  let t: Ctx;
  let variantId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(5);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function expectDatabaseIntact() {
    expect(await t.db.usersCount()).toBe(1);
    expect(await t.db.stockOf(variantId)).toBe(5);
  }

  describe.each(SQL_PAYLOADS)('SQL payload %s', (payload) => {
    const q = encodeURIComponent(payload);

    it.each([
      ['search', `/products?search=${q}`],
      ['category filter', `/products?category=${q}`],
      ['attribute filter', `/products?attributes[color]=${q}`],
      ['attribute name', `/products?attributes[${q}]=red`],
      ['min price', `/products?minPrice=${q}`],
      ['pagination', `/products?page=${q}`],
      ['path id', `/products/${q}`],
    ])('is harmless in %s', async (where, path) => {
      const started = Date.now();
      const res = await t.api.request('GET', path);

      expect(where === 'path id' ? [400, 404] : [200, 400]).toContain(
        res.status,
      );
      expect(Date.now() - started).toBeLessThan(3000);
      await expectDatabaseIntact();
    });

    it.each([
      ['email', `/manager/orders?email=${q}`],
      ['promocode', `/manager/orders?promocode=${q}`],
      ['status', `/manager/orders?status=${q}`],
      ['date', `/manager/orders?from=${q}`],
      ['payment log', `/admin/payment-log?type=${q}`],
      ['report period', `/admin/reports/sales?from=${q}`],
    ])('is harmless in staff filter: %s', async (_where, path) => {
      const res = await t.api.request('GET', path, { admin: true });

      expect([200, 400]).toContain(res.status);
      await expectDatabaseIntact();
    });

    it('cannot bypass login', async () => {
      const res = await t.api.request('POST', '/auth/login', {
        body: { email: payload, password: payload },
      });

      expect([400, 401]).toContain(res.status);
      expect(res.body.accessToken).toBeUndefined();
    });
  });

  describe('positive controls', () => {
    it('serves the seeded product in the list, in search and by id', async () => {
      const list = await t.api.request<{ items: { id: string }[] }>(
        'GET',
        '/products',
      );
      expect(list.status).toBe(200);
      expect(list.body.items).toHaveLength(1);

      const found = await t.api.request<{ items: unknown[] }>(
        'GET',
        '/products?search=Test',
      );
      expect(found.status).toBe(200);
      expect(found.body.items).toHaveLength(1);

      const byId = await t.api.request(
        'GET',
        `/products/${list.body.items[0].id}`,
      );
      expect(byId.status).toBe(200);
    });

    it.each(['/manager/orders', '/admin/payment-log', '/admin/reports/sales'])(
      'ADMIN can reach %s (ADMIN inherits MANAGER)',
      async (path) => {
        const res = await t.api.request('GET', path, { admin: true });

        expect(res.status).toBe(200);
      },
    );
  });

  describe('ORDER BY', () => {
    it.each([
      'price;DROP TABLE users',
      'password',
      '(SELECT 1)',
      'price desc, pg_sleep(5)',
    ])('rejects sort=%s', async (sort) => {
      const res = await t.api.request(
        'GET',
        `/products?sort=${encodeURIComponent(sort)}`,
      );

      expect(res.status).toBe(400);
      await expectDatabaseIntact();
    });
  });

  describe('LIKE wildcards', () => {
    it.each(['%', '_', '%%%'])(
      'treats %s as a literal character',
      async (search) => {
        const res = await t.api.request<{ items: unknown[] }>(
          'GET',
          `/products?search=${encodeURIComponent(search)}`,
        );

        expect(res.status).toBe(200);
        expect(res.body.items).toEqual([]);
      },
    );
  });

  describe('type and operator injection', () => {
    it.each([
      ['object as email', { email: { $ne: null }, password: 'x' }],
      ['array as email', { email: ['admin@test.local'], password: 'x' }],
      ['boolean password', { email: 'admin@test.local', password: true }],
      ['null password', { email: 'admin@test.local', password: null }],
    ])('rejects %s', async (_name, body) => {
      const res = await t.api.request('POST', '/auth/login', { body });

      expect(res.status).toBe(400);
    });

    it('does not pollute Object.prototype', async () => {
      const res = await t.api.request('POST', '/auth/register', {
        body: '{"email":"p@test.local","password":"Str0ng-password!","__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted":"yes"}}}',
      });

      expect([201, 400]).toContain(res.status);
      expect(({} as { polluted?: string }).polluted).toBeUndefined();
    });
  });

  describe('mass assignment', () => {
    it.each(['ADMIN', 'MANAGER'])('cannot register as %s', async (role) => {
      const creds = { email: 'evil@test.local', password: 'Str0ng-password!' };
      const reg = await t.api.request('POST', '/auth/register', {
        body: { ...creds, role },
      });
      expect([201, 400]).toContain(reg.status);
      if (reg.status === 400) return;

      const login = await t.api.request<{ accessToken: string }>(
        'POST',
        '/auth/login',
        {
          body: creds,
        },
      );
      const res = await t.api.request('GET', '/manager/orders', {
        headers: { authorization: `Bearer ${login.body.accessToken}` },
      });
      expect(res.status).toBe(403);
    });

    it('cannot set status, total or discount at checkout', async () => {
      const res = await t.api.request<{ id: string }>('POST', '/orders', {
        body: {
          cartId: await t.api.cartWith(variantId),
          email: 'buyer@test.local',
          deliveryMethod: 'COURIER',
          address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
          status: 'PAID',
          total: 1,
          discount: 9999,
        },
      });

      if (res.status === 400) return expect(await t.db.ordersCount()).toBe(0);
      expect(res.status).toBe(201);
      expect(await t.db.orderStatus(res.body.id)).toBe('PENDING_PAYMENT');
      const amounts = await t.db.orderAmounts(res.body.id);
      expect(amounts.discount).toBe(0);
      expect(amounts.total).toBeGreaterThanOrEqual(10000);
    });
  });

  describe('header injection into emails', () => {
    it.each([
      'a@test.local\r\nBcc: victim@test.local',
      'a@test.local\nSubject: you won',
      'a@test.local, victim@test.local',
    ])('rejects guest email %j', async (email) => {
      const res = await t.api.request('POST', '/orders', {
        body: {
          cartId: await t.api.cartWith(variantId),
          email,
          deliveryMethod: 'COURIER',
          address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
        },
      });

      expect(res.status).toBe(400);
      expect(await t.db.ordersCount()).toBe(0);
    });
  });

  describe('token injection', () => {
    const b64 = (value: unknown) =>
      Buffer.from(JSON.stringify(value)).toString('base64url');
    const payload = b64({ sub: randomUUID(), role: 'ADMIN' });
    const signedWith = (secret: string) => {
      const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${payload}`;
      return `${head}.${createHmac('sha256', secret).update(head).digest('base64url')}`;
    };

    it.each([
      ['alg none', `${b64({ alg: 'none', typ: 'JWT' })}.${payload}.`],
      ['wrong secret', signedWith('attacker')],
      ['garbage', 'not-a-token'],
    ])('rejects %s', async (_name, token) => {
      const res = await t.api.request('GET', '/manager/orders', {
        headers: { authorization: `Bearer ${token}` },
      });

      expect(res.status).toBe(401);
    });
  });

  describe('webhook injection', () => {
    let orderId: string;
    let paymentId: string;

    beforeEach(async () => {
      orderId = await t.api.placeOrder(variantId);
      paymentId = await t.api.startPayment(orderId);
    });

    const event = (type: string) =>
      JSON.stringify({ id: 'evt_1', type, paymentId });
    const sign = (raw: string) =>
      createHmac('sha256', process.env.PAYMENT_WEBHOOK_SECRET!)
        .update(raw)
        .digest('hex');

    it.each<[string, () => Record<string, string>]>([
      ['no signature', () => ({})],
      ['empty signature', () => ({ 'x-signature': '' })],
      ['short signature', () => ({ 'x-signature': 'ab' })],
      [
        'signature of another body',
        () => ({ 'x-signature': sign(event('payment.failed')) }),
      ],
    ])('rejects %s', async (_name, headers) => {
      const res = await t.api.request('POST', '/webhooks/payments', {
        body: event('payment.succeeded'),
        headers: headers(),
      });
      await t.jobs.drain();

      expect(res.status).toBe(401);
      expect(await t.db.orderStatus(orderId)).toBe('PENDING_PAYMENT');
    });
  });
});
