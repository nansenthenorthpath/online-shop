import { beforeEach, describe, expect, it } from 'vitest';
import { demoConfig } from './api';
import { resetDb } from './db';
import { DEMO_PASSWORD, demoFetch } from './index';

type Json = any;

async function call(method: string, path: string, options: { body?: unknown; token?: string; key?: string } = {}) {
  const res = await demoFetch(`/api${path}`, {
    method,
    headers: { ...(options.body !== undefined && { 'content-type': 'application/json' }), ...(options.token && { authorization: `Bearer ${options.token}` }), ...(options.key && { 'idempotency-key': options.key }) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  }, 0);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Json };
}

async function login(email: string, password = DEMO_PASSWORD) {
  const { body } = await call('POST', '/auth/login', { body: { email, password } });
  return body.accessToken as string;
}

async function firstInStock() {
  const { body } = await call('GET', '/products?inStock=true&limit=5');
  const product = body.items[0];
  return { product, variant: product.variants.find((v: Json) => v.stock > 2) };
}

async function placeOrder(token?: string, email = 'buyer@example.com') {
  const { variant } = await firstInStock();
  const cart = (await call('POST', '/carts', { token, body: {} })).body;
  await call('POST', `/carts/${cart.id}/items`, { token, body: { variantId: variant.id, quantity: 2 } });
  const res = await call('POST', '/orders', { token, key: crypto.randomUUID(), body: { cartId: cart.id, email, deliveryMethod: 'POST', address: { city: 'Kyiv', street: 'Main 1' } } });
  return { res, cart, variant };
}

beforeEach(() => {
  localStorage.clear();
  resetDb();
  demoConfig.payDelayMs = 0;
});

describe('demo API: catalog', () => {
  it('lists, paginates and sorts products', async () => {
    const page = (await call('GET', '/products?limit=10&page=2')).body;
    expect(page.items).toHaveLength(10);
    expect(page.page).toBe(2);
    expect(page.total).toBeGreaterThan(50);
    const asc = (await call('GET', '/products?sort=price_asc&limit=20')).body.items.map((p: Json) => Math.min(...p.variants.map((v: Json) => v.price)));
    expect([...asc].sort((a, b) => a - b)).toEqual(asc);
  });

  it('filters by category, price, stock and attributes', async () => {
    const categories = (await call('GET', '/categories')).body;
    const name = categories[0].name;
    const byCategory = (await call('GET', `/products?category=${name}&limit=100`)).body;
    expect(byCategory.items.every((p: Json) => p.category.name === name)).toBe(true);

    const priced = (await call('GET', '/products?minPrice=100000&maxPrice=200000&limit=100')).body.items;
    expect(priced.every((p: Json) => p.variants.some((v: Json) => v.price >= 100000 && v.price <= 200000))).toBe(true);

    const attr = (await call('GET', '/products?attributes[color]=black&limit=100')).body.items;
    expect(attr.length).toBeGreaterThan(0);
    expect(attr.every((p: Json) => p.variants.some((v: Json) => v.attributes.color === 'black'))).toBe(true);

    const none = (await call('GET', '/products?search=zzzz-not-there')).body;
    expect(none.total).toBe(0);
  });

  it('returns 404 for an unknown product', async () => {
    expect((await call('GET', '/products/nope')).status).toBe(404);
  });
});

describe('demo API: auth', () => {
  it('registers, rejects duplicates and logs in', async () => {
    expect((await call('POST', '/auth/register', { body: { email: 'new@user.test', password: 'Strong-pass1' } })).status).toBe(201);
    expect((await call('POST', '/auth/register', { body: { email: 'new@user.test', password: 'Strong-pass1' } })).status).toBe(409);
    const token = await login('new@user.test', 'Strong-pass1');
    expect((await call('GET', '/auth/me', { token })).body.role).toBe('CUSTOMER');
  });

  it('rejects wrong credentials and protects staff routes', async () => {
    expect((await call('POST', '/auth/login', { body: { email: 'admin@demo.shop', password: 'bad' } })).status).toBe(401);
    expect((await call('GET', '/manager/orders')).status).toBe(401);
    expect((await call('GET', '/manager/orders', { token: await login('customer@demo.shop') })).status).toBe(403);
    expect((await call('GET', '/admin/promocodes', { token: await login('manager@demo.shop') })).status).toBe(403);
  });
});

describe('demo API: cart and promocodes', () => {
  it('adds, merges, limits by stock and totals the cart', async () => {
    const { variant } = await firstInStock();
    const cart = (await call('POST', '/carts', { body: {} })).body;
    await call('POST', `/carts/${cart.id}/items`, { body: { variantId: variant.id, quantity: 1 } });
    const merged = (await call('POST', `/carts/${cart.id}/items`, { body: { variantId: variant.id, quantity: 1 } })).body;
    expect(merged.items).toHaveLength(1);
    expect(merged.items[0].quantity).toBe(2);
    expect(merged.subtotal).toBe(variant.price * 2);
    const tooMany = await call('POST', `/carts/${cart.id}/items`, { body: { variantId: variant.id, quantity: variant.stock + 1 } });
    expect(tooMany.status).toBe(409);
  });

  it('applies and removes a promocode, and explains invalid ones', async () => {
    const { variant } = await firstInStock();
    const cart = (await call('POST', '/carts', { body: {} })).body;
    await call('POST', `/carts/${cart.id}/items`, { body: { variantId: variant.id, quantity: 1 } });
    const applied = (await call('POST', `/carts/${cart.id}/promocode`, { body: { code: 'welcome10' } })).body;
    expect(applied.promocode.valid).toBe(true);
    expect(applied.discount).toBe(Math.floor(variant.price / 10));
    expect(applied.total).toBe(variant.price - applied.discount);
    expect((await call('POST', `/carts/${cart.id}/promocode`, { body: { code: 'NOPE' } })).status).toBe(404);
    await call('POST', `/carts/${cart.id}/promocode`, { body: { code: 'SPRING' } });
    const expired = (await call('GET', `/carts/${cart.id}`)).body;
    expect(expired.promocode.valid).toBe(false);
    expect(expired.promocode.error.code).toBe('PROMOCODE_EXPIRED');
    expect((await call('DELETE', `/carts/${cart.id}/promocode`)).body.promocode).toBeNull();
  });

  it('keeps a cart private to its owner', async () => {
    const token = await login('customer@demo.shop');
    const cart = (await call('POST', '/carts', { token, body: {} })).body;
    expect((await call('GET', `/carts/${cart.id}`)).status).toBe(403);
  });
});

describe('demo API: checkout and payment', () => {
  it('places an order once per idempotency key and reserves stock', async () => {
    const { variant } = await firstInStock();
    const cart = (await call('POST', '/carts', { body: {} })).body;
    await call('POST', `/carts/${cart.id}/items`, { body: { variantId: variant.id, quantity: 2 } });
    const body = { cartId: cart.id, email: 'buyer@example.com', deliveryMethod: 'COURIER', address: { city: 'Kyiv', street: 'Main 1' } };
    const first = await call('POST', '/orders', { key: 'k1', body });
    const second = await call('POST', '/orders', { key: 'k1', body });
    expect(first.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    expect(first.body.total).toBe(variant.price * 2 + 7000);
    const after = (await call('GET', `/products/${variant.productId}`)).body.variants.find((v: Json) => v.id === variant.id);
    expect(after.stock).toBe(variant.stock - 2);
  });

  it('requires the access token for guest orders', async () => {
    const { res } = await placeOrder();
    const { id, accessToken } = res.body;
    expect((await call('GET', `/orders/${id}`)).status).toBe(404);
    expect((await call('GET', `/orders/${id}?token=${accessToken}`)).status).toBe(200);
  });

  it('turns a payment into a paid order and ignores duplicate attempts', async () => {
    const { res } = await placeOrder();
    const { id, accessToken } = res.body;
    const pay = await call('POST', `/orders/${id}/payments?token=${accessToken}`, { key: 'p1', body: {} });
    expect(pay.status).toBe(201);
    expect((await call('POST', `/orders/${id}/payments?token=${accessToken}`, { key: 'p1', body: {} })).body.id).toBe(pay.body.id);
    const order = (await call('GET', `/orders/${id}?token=${accessToken}`)).body;
    expect(order.status).toBe('PAID');
    expect(order.payments[0].status).toBe('SUCCEEDED');
    expect(order.events.map((e: Json) => e.status)).toEqual(['PENDING_PAYMENT', 'PAID']);
  });

  it('fails the payment for failing buyers and allows another try', async () => {
    const { res } = await placeOrder(undefined, 'fail@example.com');
    const { id, accessToken } = res.body;
    await call('POST', `/orders/${id}/payments?token=${accessToken}`, { key: 'a', body: {} });
    const order = (await call('GET', `/orders/${id}?token=${accessToken}`)).body;
    expect(order.status).toBe('PENDING_PAYMENT');
    expect(order.payments[0].status).toBe('FAILED');
    expect((await call('POST', `/orders/${id}/payments?token=${accessToken}`, { key: 'b', body: {} })).status).toBe(201);
  });

  it('cancels an order and returns the stock', async () => {
    const { res, variant } = await placeOrder();
    const { id, accessToken } = res.body;
    expect((await call('POST', `/orders/${id}/cancel?token=${accessToken}`, { body: {} })).body.status).toBe('CANCELLED');
    const stock = (await call('GET', `/products/${variant.productId}`)).body.variants.find((v: Json) => v.id === variant.id).stock;
    expect(stock).toBe(variant.stock);
    expect((await call('POST', `/orders/${id}/cancel?token=${accessToken}`, { body: {} })).status).toBe(409);
  });

  it('lists only my orders and manages addresses', async () => {
    const token = await login('customer@demo.shop');
    const mine = (await call('GET', '/me/orders', { token })).body;
    expect(mine.total).toBeGreaterThan(0);
    const created = (await call('POST', '/me/addresses', { token, body: { city: 'Lviv', street: 'Rynok 1' } })).body;
    expect((await call('GET', '/me/addresses', { token })).body.map((a: Json) => a.id)).toContain(created.id);
    await call('DELETE', `/me/addresses/${created.id}`, { token });
    expect((await call('GET', '/me/addresses', { token })).body.map((a: Json) => a.id)).not.toContain(created.id);
    expect((await call('POST', '/me/addresses', { token, body: { city: '', street: '' } })).status).toBe(400);
  });
});

describe('demo API: manager and admin', () => {
  it('filters orders and drives the shipping flow', async () => {
    const token = await login('manager@demo.shop');
    const paid = (await call('GET', '/manager/orders?status=PAID', { token })).body;
    expect(paid.items.every((o: Json) => o.status === 'PAID')).toBe(true);
    const id = paid.items[0].id;
    expect((await call('POST', `/manager/orders/${id}/status`, { token, body: { status: 'DELIVERED' } })).status).toBe(409);
    expect((await call('POST', `/manager/orders/${id}/status`, { token, body: { status: 'SHIPPED' } })).body.status).toBe('SHIPPED');
    expect((await call('POST', `/manager/orders/${id}/status`, { token, body: { status: 'DELIVERED' } })).body.status).toBe('DELIVERED');
  });

  it('refunds by amount and by items without exceeding the total', async () => {
    const token = await login('manager@demo.shop');
    const order = (await call('GET', '/manager/orders?status=PAID', { token })).body.items[0];
    const detail = (await call('GET', `/manager/orders/${order.id}`, { token })).body;
    const line = detail.items[0];
    const quote = (await call('POST', `/manager/orders/${order.id}/refunds/quote`, { token, body: { items: [{ orderItemId: line.id, quantity: 1 }] } })).body;
    expect(quote.amount).toBeGreaterThan(0);
    const byItems = await call('POST', `/manager/orders/${order.id}/refunds`, { token, key: 'r1', body: { reason: 'Damaged', items: [{ orderItemId: line.id, quantity: 1, restock: true }] } });
    expect(byItems.body.amount).toBe(quote.amount);
    expect((await call('POST', `/manager/orders/${order.id}/refunds`, { token, key: 'r1', body: { reason: 'Damaged', items: [{ orderItemId: line.id, quantity: 1 }] } })).body.id).toBe(byItems.body.id);
    expect((await call('POST', `/manager/orders/${order.id}/refunds`, { token, body: { reason: 'Too much', amount: detail.total * 2 } })).status).toBe(409);
    const rest = detail.total - quote.amount;
    await call('POST', `/manager/orders/${order.id}/refunds`, { token, body: { reason: 'Goodwill', amount: rest } });
    expect((await call('GET', `/manager/orders/${order.id}`, { token })).body.status).toBe('REFUNDED');
  });

  it('manages products, variants and promocodes as admin', async () => {
    const token = await login('admin@demo.shop');
    const product = (await call('POST', '/admin/products', { token, body: { name: 'Test Lamp', description: '', category: 'Lighting', variants: [{ sku: 'LAMP-1', price: 12345, stock: 5, attributes: { color: 'white' } }] } })).body;
    expect(product.category.name).toBe('Lighting');
    expect((await call('POST', `/admin/products/${product.id}/variants`, { token, body: { sku: 'LAMP-1', price: 1, stock: 1 } })).status).toBe(409);
    const variant = product.variants[0];
    expect((await call('PATCH', `/admin/variants/${variant.id}`, { token, body: { stock: 9, expectedStock: 4 } })).body.code).toBe('STOCK_CHANGED');
    expect((await call('PATCH', `/admin/variants/${variant.id}`, { token, body: { stock: 9, expectedStock: 5 } })).body.stock).toBe(9);
    await call('DELETE', `/admin/variants/${variant.id}`, { token });
    expect((await call('GET', `/products/${product.id}`)).body.variants).toHaveLength(0);

    const promo = (await call('POST', '/admin/promocodes', { token, body: { code: 'NEW5', type: 'PERCENT', value: 5, minOrderAmount: 0, startsAt: new Date(Date.now() - 1000).toISOString(), endsAt: new Date(Date.now() + 1e9).toISOString(), totalLimit: 10, perCustomerLimit: 1, categories: ['Phones'] } })).body;
    expect(promo.categories[0].category.name).toBe('Phones');
    expect((await call('POST', '/admin/promocodes', { token, body: { code: 'new5', type: 'FIXED', value: 1 } })).status).toBe(409);
    expect((await call('PATCH', `/admin/promocodes/${promo.id}`, { token, body: { value: 7 } })).body.value).toBe(7);
  });

  it('builds reports and logs from orders', async () => {
    const token = await login('admin@demo.shop');
    const sales = (await call('GET', '/admin/reports/sales', { token })).body;
    expect(sales.length).toBeGreaterThan(0);
    expect(sales[0].netRevenue).toBe(sales[0].revenue - sales[0].refunds);
    const conversion = (await call('GET', '/admin/reports/conversion', { token })).body;
    expect(conversion.placed).toBeGreaterThanOrEqual(conversion.paid);
    expect((await call('GET', '/admin/reports/top-products', { token })).body.length).toBeGreaterThan(0);
    const { res } = await placeOrder();
    await call('POST', `/orders/${res.body.id}/payments?token=${res.body.accessToken}`, { key: 'x', body: {} });
    await call('GET', `/orders/${res.body.id}?token=${res.body.accessToken}`);
    expect((await call('GET', '/admin/payment-log', { token })).body[0].type).toBe('payment.create');
    expect((await call('GET', '/admin/webhook-log?type=payment.succeeded', { token })).body.length).toBeGreaterThan(0);
  });
});
