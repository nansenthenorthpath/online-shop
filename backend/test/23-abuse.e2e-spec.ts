import { randomUUID } from 'node:crypto';
import { Ctx, startApp } from './kit/app';

describe('23 abuse protection', () => {
  let t: Ctx;
  let scale: string | undefined;

  beforeAll(async () => {
    scale = process.env.RATE_LIMIT_SCALE;
    process.env.RATE_LIMIT_SCALE = '1';
    t = await startApp();
  });
  afterAll(async () => {
    process.env.RATE_LIMIT_SCALE = scale;
    await t?.app.close();
    await t?.db.close();
  });

  const from = (ip: string) => ({ 'x-forwarded-for': ip });
  const register = (email: string, ip: string) =>
    t.api.request('POST', '/auth/register', {
      body: { email, password: 'Correct-Horse-1' },
      headers: from(ip),
    });
  const login = (email: string, password: string, ip: string) =>
    t.api.request('POST', '/auth/login', {
      body: { email, password },
      headers: from(ip),
    });

  describe('login', () => {
    it('locks an account for one client after repeated wrong passwords', async () => {
      const email = `${randomUUID()}@test.local`;
      expect((await register(email, '10.0.1.1')).status).toBe(201);

      const answers: number[] = [];
      for (let i = 0; i < 6; i++)
        answers.push((await login(email, 'wrong-password', '10.0.1.2')).status);

      expect(answers.slice(0, 5)).toEqual([401, 401, 401, 401, 401]);
      const locked = await login(email, 'Correct-Horse-1', '10.0.1.2');
      expect(locked.status).toBe(429);
      expect(locked.body.code).toBe('TOO_MANY_REQUESTS');
      expect(Number(locked.headers['retry-after'])).toBeGreaterThan(0);
    });

    it('does not lock the owner out from another network', async () => {
      const email = `${randomUUID()}@test.local`;
      await register(email, '10.0.2.1');
      for (let i = 0; i < 6; i++)
        await login(email, 'wrong-password', '10.0.2.2');

      expect((await login(email, 'Correct-Horse-1', '10.0.2.3')).status).toBe(
        200,
      );
    });

    it('forgets earlier failures after a successful login', async () => {
      const email = `${randomUUID()}@test.local`;
      await register(email, '10.0.3.1');
      for (let i = 0; i < 4; i++)
        await login(email, 'wrong-password', '10.0.3.2');
      expect((await login(email, 'Correct-Horse-1', '10.0.3.2')).status).toBe(
        200,
      );

      for (let i = 0; i < 4; i++)
        expect((await login(email, 'wrong-password', '10.0.3.2')).status).toBe(
          401,
        );
    });

    it('limits how many logins one client can try across accounts', async () => {
      const answers: number[] = [];
      for (let i = 0; i < 25; i++)
        answers.push(
          (await login(`${randomUUID()}@test.local`, 'whatever-1', '10.0.4.1'))
            .status,
        );

      expect(answers).toContain(429);
      expect(
        (await login('a@test.local', 'whatever-1', '10.0.4.2')).status,
      ).toBe(401);
    });
  });

  it('limits registrations from one client', async () => {
    const answers: number[] = [];
    for (let i = 0; i < 7; i++)
      answers.push(
        (await register(`${randomUUID()}@test.local`, '10.0.5.1')).status,
      );

    expect(answers.slice(0, 5).every((s) => s === 201)).toBe(true);
    expect(answers[6]).toBe(429);
  });

  it('limits how many promocodes one client can try', async () => {
    const cart = await t.api.request<{ id: string }>('POST', '/carts', {
      body: {},
    });
    const answers: number[] = [];
    for (let i = 0; i < 25; i++) {
      const res = await t.api.request(
        'POST',
        `/carts/${cart.body.id}/promocode`,
        {
          body: { code: `GUESS${i}` },
          headers: from('10.0.6.1'),
        },
      );
      answers.push(res.status);
    }
    expect(answers).toContain(429);
  });

  describe('payment webhook', () => {
    const unsigned = (ip: string) =>
      t.api.request('POST', '/webhooks/payments', {
        body: { id: randomUUID(), type: 'payment.succeeded', paymentId: 'x' },
        headers: { ...from(ip), 'x-signature': '0'.repeat(64) },
      });

    it('does not store the body of an unsigned request', async () => {
      expect((await unsigned('10.0.7.1')).status).toBe(401);
      expect(await t.db.webhookBodiesOf('invalid signature')).toEqual(['']);
    });

    it('throttles a client that keeps sending unsigned requests', async () => {
      const answers: number[] = [];
      for (let i = 0; i < 35; i++)
        answers.push((await unsigned('10.0.7.2')).status);
      expect(answers).toContain(429);
    });
  });

  it('rejects a catalog query with too many attribute filters', async () => {
    const filters = Array.from(
      { length: 11 },
      (_, i) => `attributes[a${i}]=x`,
    ).join('&');
    expect((await t.api.request('GET', `/products?${filters}`)).status).toBe(
      400,
    );
    const few = Array.from({ length: 3 }, (_, i) => `attributes[a${i}]=x`).join(
      '&',
    );
    expect((await t.api.request('GET', `/products?${few}`)).status).toBe(200);
  });

  it('sends security headers and hides the framework', async () => {
    const res = await t.api.request('GET', '/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain(
      "frame-ancestors 'none'",
    );
  });

  it('does not serve the API documentation unless it is enabled', async () => {
    expect((await t.api.request('GET', '/docs')).status).toBe(404);
  });
});
