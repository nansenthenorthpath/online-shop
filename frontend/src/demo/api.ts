import { getDb, save, uid } from './db';
import type { DCart, DOrder, DProduct, DPromocode, DUser, DVariant, Status } from './types';

export type Req = { method: string; path: string; query: URLSearchParams; body: any; headers: Headers };
export type Res = { status: number; body: unknown };

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
const fail = (status: number, code: string, message: string, details?: unknown): never => {
  throw new HttpError(status, code, message, details);
};

export const demoConfig = { payDelayMs: 3500 };
const idempotent = new Map<string, unknown>();
const now = () => new Date().toISOString();

function auth(req: Req): DUser | undefined {
  const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
  if (!token?.startsWith('demo.')) return undefined;
  return getDb().users.find((u) => u.id === token.slice(5));
}
function need(req: Req, ...roles: DUser['role'][]): DUser {
  const user = auth(req);
  if (!user) return fail(401, 'UNAUTHORIZED', 'Sign in to continue');
  if (roles.length && !roles.includes(user.role)) return fail(403, 'FORBIDDEN', 'You do not have access to this resource');
  return user;
}
const staffOnly = (req: Req) => need(req, 'MANAGER', 'ADMIN');

function log(kind: 'payment-log' | 'webhook-log', type: string, result: string, body: unknown, eventId: string | null = null) {
  getDb().logs.unshift({ id: uid('l'), kind, type, result, body, at: now(), eventId });
}

/* ---------- catalog ---------- */
const variantsOf = (productId: string) => getDb().variants.filter((v) => v.productId === productId);
function productJson(p: DProduct) {
  const category = getDb().categories.find((c) => c.id === p.categoryId)!;
  return { ...p, category, variants: variantsOf(p.id) };
}
const strictInt = (value: string | null, fallback: number) => (value && /^\d+$/.test(value) ? Number(value) : fallback);

function listProducts(q: URLSearchParams) {
  const db = getDb();
  const page = Math.max(1, strictInt(q.get('page'), 1));
  const limit = Math.min(100, Math.max(1, strictInt(q.get('limit'), 20)));
  const search = q.get('search')?.trim().toLowerCase();
  const category = q.get('category');
  const min = q.get('minPrice') ? Number(q.get('minPrice')) : undefined;
  const max = q.get('maxPrice') ? Number(q.get('maxPrice')) : undefined;
  const attrs = [...q].flatMap(([k, v]) => { const m = /^attributes\[(.+)\]$/.exec(k); return m ? [[m[1], v] as const] : []; });
  let list = db.products.filter((p) => {
    if (search && !p.name.toLowerCase().includes(search)) return false;
    if (category && db.categories.find((c) => c.id === p.categoryId)?.name !== category) return false;
    return variantsOf(p.id).some((v) =>
      (min === undefined || v.price >= min) && (max === undefined || v.price <= max) &&
      (q.get('inStock') !== 'true' || v.stock > 0) && attrs.every(([k, val]) => v.attributes[k] === val));
  });
  const low = (p: DProduct) => Math.min(...variantsOf(p.id).map((v) => v.price));
  const sort = q.get('sort') ?? 'newest';
  list = [...list].sort((a, b) =>
    sort === 'name' ? a.name.localeCompare(b.name) : sort === 'price_asc' ? low(a) - low(b) : sort === 'price_desc' ? low(b) - low(a) : b.createdAt.localeCompare(a.createdAt));
  return { items: list.slice((page - 1) * limit, page * limit).map(productJson), total: list.length, page, limit };
}

/* ---------- cart ---------- */
function cartJson(cart: DCart) {
  const db = getDb();
  const items = cart.items.map((it) => {
    const v = db.variants.find((x) => x.id === it.variantId)!;
    const p = db.products.find((x) => x.id === v.productId)!;
    return {
      variantId: v.id, name: p.name, sku: v.sku, attributes: v.attributes, quantity: it.quantity, price: v.price,
      priceWhenAdded: it.priceWhenAdded, priceChanged: v.price !== it.priceWhenAdded, available: v.stock, inStock: v.stock >= it.quantity, lineTotal: v.price * it.quantity,
    };
  });
  const subtotal = items.reduce((s, i) => s + i.lineTotal, 0);
  let promocode: { code: string; valid: boolean; discount: number; error?: { code: string; message: string } } | null = null;
  let discount = 0;
  if (cart.promocode) {
    const check = checkPromo(cart.promocode, cart, subtotal);
    promocode = check;
    if (check.valid) discount = check.discount;
  }
  return { id: cart.id, items, subtotal, promocode, discount, total: subtotal - discount };
}

function checkPromo(code: string, cart: DCart, subtotal: number, email?: string) {
  const db = getDb();
  const p = db.promocodes.find((x) => x.code.toLowerCase() === code.toLowerCase());
  const bad = (c: string, message: string) => ({ code, valid: false, discount: 0, error: { code: c, message } });
  if (!p) return bad('PROMOCODE_NOT_FOUND', 'Promocode not found');
  const t = Date.now();
  if (t < new Date(p.startsAt).getTime()) return bad('PROMOCODE_NOT_STARTED', 'This promocode is not active yet');
  if (t > new Date(p.endsAt).getTime()) return bad('PROMOCODE_EXPIRED', 'This promocode has expired');
  if (p.usedCount >= p.totalLimit) return bad('PROMOCODE_EXHAUSTED', 'This promocode has been used up');
  if (subtotal < p.minOrderAmount) return bad('PROMOCODE_MIN_AMOUNT', `Minimum order is ${(p.minOrderAmount / 100).toFixed(2)} UAH`);
  void email;
  let base = subtotal;
  if (p.categoryIds.length) {
    base = cart.items.reduce((s, it) => {
      const v = db.variants.find((x) => x.id === it.variantId)!;
      const prod = db.products.find((x) => x.id === v.productId)!;
      return p.categoryIds.includes(prod.categoryId) ? s + v.price * it.quantity : s;
    }, 0);
    if (base === 0) return bad('PROMOCODE_CATEGORY', 'This promocode does not apply to the items in your cart');
  }
  const discount = p.type === 'PERCENT' ? Math.floor((base * p.value) / 100) : Math.min(p.value, base);
  return { code: p.code, valid: true, discount };
}

function findCart(req: Req, id: string) {
  const cart = getDb().carts.find((c) => c.id === id);
  if (!cart) return fail(404, 'NOT_FOUND', 'Cart not found');
  const user = auth(req);
  if (cart.userId && cart.userId !== user?.id) return fail(403, 'FORBIDDEN', 'This cart belongs to another account');
  return cart;
}

/* ---------- orders ---------- */
function settle(o: DOrder) {
  const t = Date.now();
  for (const pay of o.payments) {
    if (pay.status !== 'PENDING' || t - new Date(pay.createdAt).getTime() < demoConfig.payDelayMs) continue;
    const declined = o.email.toLowerCase().startsWith('fail');
    pay.status = declined ? 'FAILED' : 'SUCCEEDED';
    log('webhook-log', declined ? 'payment.failed' : 'payment.succeeded', declined ? 'failed' : 'paid', JSON.stringify({ orderId: o.id, amount: pay.amount }), pay.id);
    if (!declined && o.status === 'PENDING_PAYMENT') {
      o.status = 'PAID';
      o.paidAt = now();
      o.events.push({ status: 'PAID', createdAt: o.paidAt });
    }
  }
  if (o.status === 'PENDING_PAYMENT' && !o.payments.some((p) => p.status === 'PENDING') && t > new Date(o.expiresAt).getTime()) {
    o.status = 'EXPIRED';
    o.events.push({ status: 'EXPIRED', createdAt: now() });
    restock(o);
  }
  save();
}
function restock(o: DOrder) {
  for (const it of o.items) {
    const v = getDb().variants.find((x) => x.id === it.variantId);
    if (v) v.stock += it.quantity - it.restockedQuantity;
  }
}
const orderJson = (o: DOrder) => {
  const { userId: _u, accessToken: _t, promocode: _p, items, ...rest } = o;
  return { ...rest, items: items.map((i) => ({ ...i, variant: { sku: i.sku, product: { name: i.name } } })) };
};
function findOrder(req: Req, id: string) {
  const o = getDb().orders.find((x) => x.id === id);
  if (!o) return fail(404, 'NOT_FOUND', 'Order not found');
  const user = auth(req);
  const token = req.query.get('token');
  const allowed = (token && token === o.accessToken) || (user && (user.id === o.userId || user.role !== 'CUSTOMER'));
  if (!allowed) return fail(404, 'NOT_FOUND', 'Order not found');
  settle(o);
  return o;
}
const DELIVERY = [{ method: 'COURIER', cost: 7000 }, { method: 'POST', cost: 5000 }, { method: 'PICKUP', cost: 0 }];

function createOrder(req: Req) {
  const key = req.headers.get('idempotency-key');
  if (key && idempotent.has(`order:${key}`)) return { status: 201, body: idempotent.get(`order:${key}`) };
  const db = getDb();
  const b = req.body ?? {};
  const cart = findCart(req, String(b.cartId));
  if (cart.items.length === 0) fail(400, 'CART_EMPTY', 'Your cart is empty');
  const email = String(b.email ?? '').trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) fail(400, 'VALIDATION', 'Enter a valid email');
  const delivery = DELIVERY.find((d) => d.method === b.deliveryMethod) ?? fail(400, 'VALIDATION', 'Unknown delivery method');
  if (!b.address?.city || !b.address?.street) fail(400, 'VALIDATION', 'Address is required');
  const json = cartJson(cart);
  const short = json.items.find((i) => i.available < i.quantity);
  if (short) fail(409, 'INSUFFICIENT_STOCK', `Only ${short.available} left of ${short.name}`);
  const user = auth(req);
  const t = now();
  const items = json.items.map((i) => ({ id: uid('i'), variantId: i.variantId, sku: i.sku, name: i.name, price: i.price, quantity: i.quantity, discount: 0, refundedQuantity: 0, restockedQuantity: 0 }));
  if (json.discount > 0) {
    let left = json.discount;
    items.forEach((it, idx) => { const share = idx === items.length - 1 ? left : Math.floor((json.discount * it.price * it.quantity) / json.subtotal); it.discount = share; left -= share; });
  }
  const order: DOrder = {
    id: uid('o'), number: ++db.orderSeq, userId: user?.id ?? null, email, status: 'PENDING_PAYMENT', deliveryMethod: delivery.method,
    address: { city: String(b.address.city).trim(), street: String(b.address.street).trim() }, discount: json.discount, deliveryCost: delivery.cost,
    total: json.total + delivery.cost, refundedAmount: 0, expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(), paidAt: null, createdAt: t,
    accessToken: uid('tok'), promocode: json.promocode?.valid ? json.promocode.code : null, items, events: [{ status: 'PENDING_PAYMENT', createdAt: t }], payments: [], refunds: [],
  };
  for (const it of items) db.variants.find((v) => v.id === it.variantId)!.stock -= it.quantity;
  if (order.promocode) db.promocodes.find((p) => p.code === order.promocode)!.usedCount += 1;
  db.orders.unshift(order);
  db.carts = db.carts.filter((c) => c.id !== cart.id);
  save();
  const body = { id: order.id, number: order.number, status: order.status, total: order.total, discount: order.discount, deliveryCost: order.deliveryCost, expiresAt: order.expiresAt, accessToken: order.accessToken };
  if (key) idempotent.set(`order:${key}`, body);
  return { status: 201, body };
}

function cancel(o: DOrder) {
  if (!['PENDING_PAYMENT', 'PAID'].includes(o.status)) fail(409, 'INVALID_STATE', 'This order can no longer be cancelled');
  o.status = 'CANCELLED';
  o.events.push({ status: 'CANCELLED', createdAt: now() });
  restock(o);
  save();
  return o;
}

function refundUnit(it: DOrder['items'][number]) {
  return Math.floor((it.price * it.quantity - it.discount) / it.quantity);
}
function quote(o: DOrder, items: { orderItemId: string; quantity: number }[]) {
  const available = o.total - o.refundedAmount;
  let amount = 0;
  for (const sel of items) {
    const line = o.items.find((i) => i.id === sel.orderItemId);
    if (!line) fail(400, 'VALIDATION', 'Unknown order item');
    if (sel.quantity > line!.quantity - line!.refundedQuantity) fail(409, 'REFUND_EXCEEDS', 'You cannot refund more units than were bought');
    amount += refundUnit(line!) * sel.quantity;
  }
  return { amount: Math.min(amount, available), available };
}

function managerList(q: URLSearchParams) {
  const page = Math.max(1, strictInt(q.get('page'), 1));
  const limit = 20;
  const from = q.get('from'); const to = q.get('to');
  const min = q.get('minTotal'); const max = q.get('maxTotal');
  const list = getDb().orders.filter((o) =>
    (!q.get('status') || o.status === q.get('status')) && (!q.get('email') || o.email === q.get('email')) &&
    (!q.get('promocode') || o.promocode?.toLowerCase() === q.get('promocode')!.toLowerCase()) &&
    (!from || o.createdAt >= from) && (!to || o.createdAt <= to) &&
    (!min || o.total >= Number(min)) && (!max || o.total <= Number(max)));
  return { items: list.slice((page - 1) * limit, page * limit).map(orderJson), total: list.length, page, limit };
}
const managerOrderJson = (o: DOrder) => ({ ...orderJson(o), items: o.items.map((i) => ({ ...i, variant: { sku: i.sku, product: { name: i.name } } })) });

/* ---------- reports ---------- */
function range(q: URLSearchParams) {
  const to = q.get('to') ?? now();
  const from = q.get('from') ?? new Date(Date.now() - 30 * 86_400_000).toISOString();
  return getDb().orders.filter((o) => o.createdAt >= from && o.createdAt <= to);
}
const isPaid = (o: DOrder) => ['PAID', 'SHIPPED', 'DELIVERED', 'REFUNDED'].includes(o.status);

/* ---------- router ---------- */
type Handler = (req: Req, params: string[]) => Res | unknown;
const routes: [string, RegExp, Handler][] = [];
const route = (method: string, pattern: string, handler: Handler) =>
  routes.push([method, new RegExp(`^${pattern.replace(/:\w+/g, '([^/]+)')}$`), handler]);

route('POST', '/auth/register', (req) => {
  const { email, password } = req.body ?? {};
  if (!/^\S+@\S+\.\S+$/.test(email ?? '')) fail(400, 'VALIDATION', 'Enter a valid email');
  if (!password || password.length < 8) fail(400, 'VALIDATION', 'Password must be at least 8 characters');
  const db = getDb();
  if (db.users.some((u) => u.email === String(email).toLowerCase())) fail(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  const user: DUser = { id: uid('u'), email: String(email).toLowerCase(), password, role: 'CUSTOMER' };
  db.users.push(user);
  save();
  return { status: 201, body: { id: user.id, email: user.email, role: user.role } };
});
route('POST', '/auth/login', (req) => {
  const { email, password, cartId } = req.body ?? {};
  const user = getDb().users.find((u) => u.email === String(email ?? '').toLowerCase() && u.password === password);
  if (!user) return fail(401, 'INVALID_CREDENTIALS', 'Wrong email or password');
  const cart = getDb().carts.find((c) => c.id === cartId && !c.userId);
  if (cart) { cart.userId = user.id; save(); }
  return { status: 201, body: { accessToken: `demo.${user.id}` } };
});
route('GET', '/auth/me', (req) => { const u = need(req); return { id: u.id, email: u.email, role: u.role }; });

route('GET', '/categories', () => getDb().categories);
route('GET', '/products', (req) => listProducts(req.query));
route('GET', '/products/:id', (_r, [id]) => {
  const p = getDb().products.find((x) => x.id === id);
  return p ? productJson(p) : fail(404, 'NOT_FOUND', 'Product not found');
});
route('GET', '/delivery-options', () => DELIVERY);

route('POST', '/carts', (req) => {
  const cart: DCart = { id: uid('cart'), userId: auth(req)?.id ?? null, items: [], promocode: null };
  getDb().carts.push(cart);
  save();
  return { status: 201, body: cartJson(cart) };
});
route('GET', '/carts/:id', (req, [id]) => cartJson(findCart(req, id)));
route('POST', '/carts/:id/items', (req, [id]) => {
  const cart = findCart(req, id);
  const { variantId, quantity } = req.body ?? {};
  const v = getDb().variants.find((x) => x.id === variantId) ?? fail(404, 'NOT_FOUND', 'Variant not found');
  if (!Number.isInteger(quantity) || quantity < 1) fail(400, 'VALIDATION', 'Quantity must be at least 1');
  const line = cart.items.find((i) => i.variantId === variantId);
  const next = (line?.quantity ?? 0) + quantity;
  if (next > v.stock) fail(409, 'INSUFFICIENT_STOCK', `Only ${v.stock} left in stock`);
  if (line) line.quantity = next; else cart.items.push({ variantId, quantity, priceWhenAdded: v.price });
  save();
  return { status: 201, body: cartJson(cart) };
});
route('PATCH', '/carts/:id/items/:variant', (req, [id, variant]) => {
  const cart = findCart(req, id);
  const line = cart.items.find((i) => i.variantId === variant) ?? fail(404, 'NOT_FOUND', 'Item not in cart');
  const v = getDb().variants.find((x) => x.id === variant)!;
  const q = req.body?.quantity;
  if (!Number.isInteger(q) || q < 1) fail(400, 'VALIDATION', 'Quantity must be at least 1');
  if (q > v.stock) fail(409, 'INSUFFICIENT_STOCK', `Only ${v.stock} left in stock`);
  line.quantity = q;
  save();
  return cartJson(cart);
});
route('DELETE', '/carts/:id/items/:variant', (req, [id, variant]) => {
  const cart = findCart(req, id);
  cart.items = cart.items.filter((i) => i.variantId !== variant);
  save();
  return cartJson(cart);
});
route('POST', '/carts/:id/accept-prices', (req, [id]) => {
  const cart = findCart(req, id);
  for (const it of cart.items) it.priceWhenAdded = getDb().variants.find((v) => v.id === it.variantId)!.price;
  save();
  return { status: 201, body: cartJson(cart) };
});
route('POST', '/carts/:id/promocode', (req, [id]) => {
  const cart = findCart(req, id);
  const code = String(req.body?.code ?? '').trim();
  const p = getDb().promocodes.find((x) => x.code.toLowerCase() === code.toLowerCase());
  if (!p) fail(404, 'PROMOCODE_NOT_FOUND', 'Promocode not found');
  cart.promocode = p!.code;
  save();
  return { status: 201, body: cartJson(cart) };
});
route('DELETE', '/carts/:id/promocode', (req, [id]) => { const cart = findCart(req, id); cart.promocode = null; save(); return cartJson(cart); });

route('POST', '/orders', createOrder);
route('GET', '/orders/:id', (req, [id]) => orderJson(findOrder(req, id)));
route('POST', '/orders/:id/payments', (req, [id]) => {
  const key = req.headers.get('idempotency-key');
  if (key && idempotent.has(`pay:${key}`)) return { status: 201, body: idempotent.get(`pay:${key}`) };
  const o = findOrder(req, id);
  if (o.status !== 'PENDING_PAYMENT') fail(409, 'INVALID_STATE', 'This order is not awaiting payment');
  if (o.payments.some((p) => p.status === 'PENDING')) fail(409, 'PAYMENT_PENDING', 'A payment is already in progress');
  const pay = { id: uid('pay'), status: 'PENDING' as const, amount: o.total, createdAt: now() };
  o.payments.push(pay);
  log('payment-log', 'payment.create', 'created', { orderId: o.id, amount: pay.amount });
  save();
  const body = { id: pay.id, status: pay.status, amount: pay.amount, providerId: `demo_${pay.id}`, paymentUrl: null };
  if (key) idempotent.set(`pay:${key}`, body);
  return { status: 201, body };
});
route('POST', '/orders/:id/cancel', (req, [id]) => orderJson(cancel(findOrder(req, id))));

route('GET', '/me/orders', (req) => {
  const user = need(req);
  const page = Math.max(1, strictInt(req.query.get('page'), 1));
  const list = getDb().orders.filter((o) => o.userId === user.id);
  list.forEach(settle);
  return { items: list.slice((page - 1) * 20, page * 20).map(orderJson), total: list.length, page, limit: 20 };
});
route('GET', '/me/addresses', (req) => { const u = need(req); return getDb().addresses.filter((a) => a.userId === u.id).map(({ userId: _u, ...a }) => a); });
route('POST', '/me/addresses', (req) => {
  const u = need(req);
  const { city, street } = req.body ?? {};
  if (!city?.trim() || !street?.trim()) fail(400, 'VALIDATION', 'City and street are required');
  const a = { id: uid('a'), userId: u.id, city: city.trim(), street: street.trim() };
  getDb().addresses.push(a);
  save();
  return { status: 201, body: { id: a.id, city: a.city, street: a.street } };
});
route('DELETE', '/me/addresses/:id', (req, [id]) => {
  const u = need(req);
  const db = getDb();
  if (!db.addresses.some((a) => a.id === id && a.userId === u.id)) fail(404, 'NOT_FOUND', 'Address not found');
  db.addresses = db.addresses.filter((a) => a.id !== id);
  save();
  return { status: 200, body: null };
});

route('GET', '/manager/orders', (req) => { staffOnly(req); getDb().orders.slice(0, 40).forEach(settle); return managerList(req.query); });
route('GET', '/manager/orders/:id', (req, [id]) => {
  staffOnly(req);
  const o = getDb().orders.find((x) => x.id === id) ?? fail(404, 'NOT_FOUND', 'Order not found');
  settle(o!);
  return managerOrderJson(o!);
});
route('POST', '/manager/orders/:id/status', (req, [id]) => {
  staffOnly(req);
  const o = getDb().orders.find((x) => x.id === id) ?? fail(404, 'NOT_FOUND', 'Order not found');
  const next = req.body?.status as Status;
  const allowed: Record<string, Status> = { PAID: 'SHIPPED', SHIPPED: 'DELIVERED' };
  if (allowed[o!.status] !== next) fail(409, 'INVALID_TRANSITION', `An order that is ${o!.status.toLowerCase()} cannot become ${String(next).toLowerCase()}`);
  o!.status = next;
  o!.events.push({ status: next, createdAt: now() });
  save();
  return { status: 201, body: managerOrderJson(o!) };
});
route('POST', '/manager/orders/:id/cancel', (req, [id]) => {
  staffOnly(req);
  const o = getDb().orders.find((x) => x.id === id) ?? fail(404, 'NOT_FOUND', 'Order not found');
  return { status: 201, body: managerOrderJson(cancel(o!)) };
});
route('POST', '/manager/orders/:id/refunds/quote', (req, [id]) => {
  staffOnly(req);
  const o = getDb().orders.find((x) => x.id === id) ?? fail(404, 'NOT_FOUND', 'Order not found');
  return { status: 201, body: quote(o!, req.body?.items ?? []) };
});
route('POST', '/manager/orders/:id/refunds', (req, [id]) => {
  staffOnly(req);
  const key = req.headers.get('idempotency-key');
  if (key && idempotent.has(`refund:${key}`)) return { status: 201, body: idempotent.get(`refund:${key}`) };
  const o = getDb().orders.find((x) => x.id === id) ?? fail(404, 'NOT_FOUND', 'Order not found');
  if (!['PAID', 'SHIPPED', 'DELIVERED'].includes(o!.status)) fail(409, 'INVALID_STATE', 'This order cannot be refunded');
  const { reason, amount, items } = req.body ?? {};
  if (!reason) fail(400, 'VALIDATION', 'Reason is required');
  const available = o!.total - o!.refundedAmount;
  let value = amount as number;
  if (items) {
    value = quote(o!, items).amount;
    for (const sel of items) {
      const line = o!.items.find((i) => i.id === sel.orderItemId)!;
      line.refundedQuantity += sel.quantity;
      if (sel.restock) { line.restockedQuantity += sel.quantity; getDb().variants.find((v) => v.id === line.variantId)!.stock += sel.quantity; }
    }
  }
  if (!Number.isInteger(value) || value < 1) fail(400, 'VALIDATION', 'Enter an amount above 0');
  if (value > available) fail(409, 'REFUND_EXCEEDS', `You can refund at most ${(available / 100).toFixed(2)} UAH`);
  const refund = { id: uid('r'), status: 'SUCCEEDED' as const, amount: value, reason: String(reason), createdAt: now() };
  o!.refunds.push(refund);
  o!.refundedAmount += value;
  if (o!.refundedAmount >= o!.total) { o!.status = 'REFUNDED'; o!.events.push({ status: 'REFUNDED', createdAt: now() }); }
  log('payment-log', 'refund.create', 'created', { orderId: o!.id, amount: value });
  log('webhook-log', 'refund.succeeded', 'refunded', JSON.stringify({ orderId: o!.id, amount: value }), refund.id);
  save();
  const body = { id: refund.id, status: refund.status, amount: refund.amount };
  if (key) idempotent.set(`refund:${key}`, body);
  return { status: 201, body };
});

/* admin */
const skuTaken = (sku: string, except?: string) => getDb().variants.some((v) => v.sku === sku && v.id !== except);
function variantInput(b: any, base?: DVariant): Omit<DVariant, 'id' | 'productId'> {
  const sku = b.sku ?? base?.sku;
  if (!sku) fail(400, 'VALIDATION', 'SKU is required');
  if (skuTaken(sku, base?.id)) fail(409, 'SKU_TAKEN', 'This SKU is already used');
  return {
    sku, price: b.price ?? base?.price, oldPrice: b.oldPrice === undefined ? (base?.oldPrice ?? null) : b.oldPrice,
    stock: b.stock ?? base?.stock ?? 0, attributes: b.attributes ?? base?.attributes ?? {},
  };
}
function categoryId(name: string) {
  const db = getDb();
  let c = db.categories.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  if (!c) { c = { id: uid('c'), name: name.trim() }; db.categories.push(c); }
  return c.id;
}
route('POST', '/admin/products', (req) => {
  need(req, 'ADMIN');
  const b = req.body ?? {};
  if (!b.name?.trim() || !b.category?.trim()) fail(400, 'VALIDATION', 'Name and category are required');
  const p: DProduct = { id: uid('p'), name: b.name.trim(), description: b.description ?? '', photoUrl: b.photoUrl ?? null, categoryId: categoryId(b.category), createdAt: now() };
  getDb().products.push(p);
  for (const v of b.variants ?? []) getDb().variants.push({ id: uid('v'), productId: p.id, ...variantInput(v) });
  save();
  return { status: 201, body: productJson(p) };
});
route('PATCH', '/admin/products/:id', (req, [id]) => {
  need(req, 'ADMIN');
  const p = getDb().products.find((x) => x.id === id) ?? fail(404, 'NOT_FOUND', 'Product not found');
  const b = req.body ?? {};
  if (b.name !== undefined) p!.name = b.name.trim();
  if (b.description !== undefined) p!.description = b.description;
  if (b.photoUrl !== undefined) p!.photoUrl = b.photoUrl;
  if (b.category) p!.categoryId = categoryId(b.category);
  save();
  return productJson(p!);
});
route('POST', '/admin/products/:id/variants', (req, [id]) => {
  need(req, 'ADMIN');
  if (!getDb().products.some((p) => p.id === id)) fail(404, 'NOT_FOUND', 'Product not found');
  const v: DVariant = { id: uid('v'), productId: id, ...variantInput(req.body ?? {}) };
  getDb().variants.push(v);
  save();
  return { status: 201, body: v };
});
route('PATCH', '/admin/variants/:id', (req, [id]) => {
  need(req, 'ADMIN');
  const v = getDb().variants.find((x) => x.id === id) ?? fail(404, 'NOT_FOUND', 'Variant not found');
  const b = req.body ?? {};
  if (b.expectedStock !== undefined && b.expectedStock !== v!.stock) fail(409, 'STOCK_CHANGED', 'The stock changed while you were editing. Load the current stock and try again.');
  Object.assign(v!, variantInput(b, v!));
  save();
  return v;
});
route('DELETE', '/admin/variants/:id', (req, [id]) => {
  need(req, 'ADMIN');
  const db = getDb();
  if (!db.variants.some((v) => v.id === id)) fail(404, 'NOT_FOUND', 'Variant not found');
  db.variants = db.variants.filter((v) => v.id !== id);
  save();
  return { status: 200, body: null };
});

const promoJson = (p: DPromocode) => {
  const { categoryIds, ...rest } = p;
  return { ...rest, categories: categoryIds.map((cid) => ({ category: { name: getDb().categories.find((c) => c.id === cid)?.name ?? '' } })) };
};
function promoInput(b: any, base?: DPromocode): DPromocode {
  const db = getDb();
  if (!b.code?.trim() && !base) fail(400, 'VALIDATION', 'Code is required');
  const code = (b.code ?? base!.code).trim();
  if (db.promocodes.some((p) => p.code.toLowerCase() === code.toLowerCase() && p.id !== base?.id)) fail(409, 'CODE_TAKEN', 'This code already exists');
  return {
    id: base?.id ?? uid('d'), code, type: b.type ?? base!.type, value: b.value ?? base!.value, minOrderAmount: b.minOrderAmount ?? base?.minOrderAmount ?? 0,
    startsAt: b.startsAt ?? base!.startsAt, endsAt: b.endsAt ?? base!.endsAt, totalLimit: b.totalLimit ?? base!.totalLimit, perCustomerLimit: b.perCustomerLimit ?? base!.perCustomerLimit,
    usedCount: base?.usedCount ?? 0, categoryIds: (b.categories ?? base?.categoryIds.map((cid) => db.categories.find((c) => c.id === cid)!.name) ?? []).map((n: string) => categoryId(n)),
  };
}
route('GET', '/admin/promocodes', (req) => { need(req, 'ADMIN'); return getDb().promocodes.map(promoJson); });
route('POST', '/admin/promocodes', (req) => { need(req, 'ADMIN'); const p = promoInput(req.body ?? {}); getDb().promocodes.push(p); save(); return { status: 201, body: promoJson(p) }; });
route('PATCH', '/admin/promocodes/:id', (req, [id]) => {
  need(req, 'ADMIN');
  const db = getDb();
  const i = db.promocodes.findIndex((p) => p.id === id);
  if (i < 0) fail(404, 'NOT_FOUND', 'Promocode not found');
  db.promocodes[i] = promoInput(req.body ?? {}, db.promocodes[i]);
  save();
  return promoJson(db.promocodes[i]);
});

route('GET', '/admin/reports/sales', (req) => {
  need(req, 'ADMIN');
  const days = new Map<string, { paidOrders: number; revenue: number; refunds: number }>();
  for (const o of range(req.query).filter(isPaid)) {
    const day = o.createdAt.slice(0, 10);
    const d = days.get(day) ?? { paidOrders: 0, revenue: 0, refunds: 0 };
    d.paidOrders += 1; d.revenue += o.total; d.refunds += o.refundedAmount;
    days.set(day, d);
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([day, d]) => ({ day, ...d, netRevenue: d.revenue - d.refunds, averageOrder: Math.round(d.revenue / d.paidOrders) }));
});
route('GET', '/admin/reports/conversion', (req) => {
  need(req, 'ADMIN');
  const list = range(req.query);
  const paid = list.filter(isPaid).length;
  return { placed: list.length, paid, expired: list.filter((o) => o.status === 'EXPIRED').length, cancelled: list.filter((o) => o.status === 'CANCELLED').length, paidShare: list.length ? paid / list.length : 0 };
});
route('GET', '/admin/reports/top-products', (req) => {
  need(req, 'ADMIN');
  const map = new Map<string, { id: string; name: string; quantity: number; revenue: number }>();
  for (const o of range(req.query).filter(isPaid)) for (const it of o.items) {
    const v = getDb().variants.find((x) => x.id === it.variantId);
    const key = v?.productId ?? it.name;
    const row = map.get(key) ?? { id: key, name: it.name, quantity: 0, revenue: 0 };
    row.quantity += it.quantity; row.revenue += it.price * it.quantity - it.discount;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10);
});
route('GET', '/admin/reports/promocodes', (req) => {
  need(req, 'ADMIN');
  const map = new Map<string, { code: string; uses: number; discounts: number; revenue: number }>();
  for (const o of range(req.query).filter(isPaid)) if (o.promocode) {
    const row = map.get(o.promocode) ?? { code: o.promocode, uses: 0, discounts: 0, revenue: 0 };
    row.uses += 1; row.discounts += o.discount; row.revenue += o.total;
    map.set(o.promocode, row);
  }
  return [...map.values()].sort((a, b) => b.uses - a.uses);
});
for (const kind of ['payment-log', 'webhook-log'] as const) {
  route('GET', `/admin/${kind}`, (req) => {
    need(req, 'ADMIN');
    const page = Math.max(1, strictInt(req.query.get('page'), 1));
    const list = getDb().logs.filter((l) => l.kind === kind && (!req.query.get('type') || l.type === req.query.get('type')) && (!req.query.get('result') || l.result === req.query.get('result')));
    return list.slice((page - 1) * 20, page * 20).map((l) => (kind === 'payment-log'
      ? { id: l.id, type: l.type, body: l.body, result: l.result, createdAt: l.at }
      : { id: l.id, eventId: l.eventId, type: l.type, body: l.body, result: l.result, receivedAt: l.at }));
  });
}

export function handle(req: Req): Res {
  const hit = routes.find(([m, re]) => m === req.method && re.test(req.path));
  try {
    if (!hit) fail(404, 'NOT_FOUND', 'Not found');
    const params = hit![1].exec(req.path)!.slice(1).map(decodeURIComponent);
    const out = hit![2](req, params) as Res | unknown;
    if (out && typeof out === 'object' && 'status' in out && 'body' in out) return out as Res;
    return { status: 200, body: out };
  } catch (error) {
    if (error instanceof HttpError) return { status: error.status, body: { code: error.code, message: error.message, ...(error.details !== undefined && { details: error.details }) } };
    throw error;
  }
}
