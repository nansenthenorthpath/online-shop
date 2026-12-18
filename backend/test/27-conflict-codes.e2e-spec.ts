import { randomUUID } from 'node:crypto';
import { Ctx, startApp } from './kit/app';

describe('27 conflict codes', () => {
  let t: Ctx;

  beforeAll(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterAll(async () => {
    await t?.app.close();
    await t?.db.close();
  });

  const product = (sku: string) =>
    t.api.request<{ variants: { id: string }[] }>('POST', '/admin/products', {
      admin: true,
      body: {
        name: 'P',
        description: 'd',
        category: 'c',
        variants: [{ sku, price: 100, stock: 5, attributes: {} }],
      },
    });

  it('names a taken email', async () => {
    const body = {
      email: `${randomUUID()}@test.local`,
      password: 'Password-1',
    };
    await t.api.request('POST', '/auth/register', { body });
    const again = await t.api.request('POST', '/auth/register', { body });
    expect([again.status, again.body.code]).toEqual([409, 'EMAIL_TAKEN']);
  });

  it('names a taken SKU', async () => {
    const sku = randomUUID();
    await product(sku);
    const again = await product(sku);
    expect([again.status, again.body.code]).toEqual([409, 'SKU_TAKEN']);
  });

  it('names a taken promocode', async () => {
    const code = `C${Date.now()}`;
    await t.api.createPromocode(code, 5);
    const again = await t.api.request('POST', '/admin/promocodes', {
      admin: true,
      body: {
        code,
        type: 'FIXED',
        value: 100,
        minOrderAmount: 0,
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        totalLimit: 5,
        perCustomerLimit: 1,
      },
    });
    expect([again.status, again.body.code]).toEqual([409, 'PROMOCODE_EXISTS']);
  });

  it('refuses to delete a variant that was ordered', async () => {
    const variantId = await t.api.createVariant(5);
    await t.api.placeOrder(variantId);
    const res = await t.api.request('DELETE', `/admin/variants/${variantId}`, {
      admin: true,
    });
    expect([res.status, res.body.code]).toEqual([409, 'IN_USE']);
  });

  it('answers 404 for a variant that does not exist', async () => {
    const res = await t.api.request(
      'PATCH',
      '/admin/variants/00000000-0000-4000-8000-000000000000',
      { admin: true, body: { price: 1 } },
    );
    expect(res.status).toBe(404);
  });
});
