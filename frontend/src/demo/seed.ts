import type { DB, DOrder, DOrderItem, Status } from './types';

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATALOG: Record<string, { items: string[]; price: [number, number]; axes: 'apparel' | 'storage' | 'plain' }> = {
  Phones: { items: ['Nova X', 'Pulse 5', 'Aero Lite', 'Zen Max', 'Orbit S'], price: [8000, 42000], axes: 'storage' },
  Laptops: { items: ['Slate 14', 'Forge 16', 'Air Book', 'Studio Pro', 'Edge 13'], price: [24000, 95000], axes: 'storage' },
  Headphones: { items: ['Halo ANC', 'Beat Mini', 'Studio Over-Ear', 'Sport Buds', 'Calm Pro'], price: [1200, 9500], axes: 'apparel' },
  Watches: { items: ['Tempo Sport', 'Classic Steel', 'Trail GPS', 'Pulse Band', 'Minimal 40'], price: [2500, 18000], axes: 'apparel' },
  Cameras: { items: ['Lens Prime', 'Action Cam 4K', 'Compact Z', 'Mirrorless R', 'Instant Print'], price: [4500, 52000], axes: 'plain' },
  Accessories: { items: ['USB-C Hub', 'Leather Case', 'Fast Charger', 'Cable Pack', 'Desk Stand'], price: [300, 3200], axes: 'apparel' },
  Gaming: { items: ['Pad Pro', 'Rapid Keyboard', 'Precision Mouse', 'Arena Headset', 'Stream Deck'], price: [900, 7800], axes: 'apparel' },
  Home: { items: ['Smart Lamp', 'Air Purifier', 'Robot Vacuum', 'Coffee Maker', 'Wi-Fi Plug'], price: [700, 14500], axes: 'plain' },
};
const COLORS = ['black', 'white', 'silver', 'blue', 'red'];
const SIZES = ['S', 'M', 'L', 'XL'];
const STORAGE = ['128GB', '256GB', '512GB'];
const iso = (offsetDays: number, hour = 12) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

export function buildSeed(): DB {
  const rand = rng(20260101);
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  let n = 0;
  const id = (prefix: string) => `${prefix}-${(++n).toString(36).padStart(4, '0')}`;

  const db: DB = {
    seq: 0, orderSeq: 100000,
    users: [
      { id: 'u-admin', email: 'admin@demo.shop', password: 'Demo-pass1', role: 'ADMIN' },
      { id: 'u-manager', email: 'manager@demo.shop', password: 'Demo-pass1', role: 'MANAGER' },
      { id: 'u-customer', email: 'customer@demo.shop', password: 'Demo-pass1', role: 'CUSTOMER' },
    ],
    categories: [], products: [], variants: [], carts: [], promocodes: [], orders: [], addresses: [], logs: [],
  };
  db.addresses.push({ id: id('a'), userId: 'u-customer', city: 'Kyiv', street: 'Khreshchatyk 1' });

  let created = 0;
  for (const [name, def] of Object.entries(CATALOG)) {
    const category = { id: id('c'), name };
    db.categories.push(category);
    for (const base of def.items) {
      for (const edition of ['', ' II']) {
        const product = {
          id: id('p'), name: `${base}${edition}`.trim(),
          description: `${base}${edition} from the ${name.toLowerCase()} range. Tested, supported and ready to ship.`,
          photoUrl: null, categoryId: category.id, createdAt: iso(-(created++), 10),
        };
        db.products.push(product);
        const price = Math.round((def.price[0] + rand() * (def.price[1] - def.price[0])) / 10) * 10;
        const combos: Record<string, string>[] =
          def.axes === 'storage' ? STORAGE.flatMap((s) => ['black', 'silver'].map((c) => ({ storage: s, color: c })))
          : def.axes === 'apparel' ? ['black', 'white', pick(COLORS)].filter((c, i, a) => a.indexOf(c) === i).flatMap((c) => SIZES.slice(0, 2 + Math.floor(rand() * 3)).map((s) => ({ color: c, size: s })))
          : COLORS.slice(0, 1 + Math.floor(rand() * 3)).map((c) => ({ color: c }));
        combos.forEach((attributes, index) => {
          const step = def.axes === 'storage' ? Object.keys(attributes).length && STORAGE.indexOf(attributes.storage) : 0;
          const variantPrice = (price + step * Math.round(price * 0.18)) * 100;
          const onSale = rand() < 0.2;
          db.variants.push({
            id: id('v'), productId: product.id, sku: `${name.slice(0, 3).toUpperCase()}-${product.id.slice(2)}-${index + 1}`,
            price: onSale ? Math.round(variantPrice * 0.85) : variantPrice, oldPrice: onSale ? variantPrice : null,
            stock: rand() < 0.08 ? 0 : Math.floor(rand() * 60) + 1, attributes,
          });
        });
      }
    }
  }

  const start = iso(-30, 0);
  const end = iso(300, 0);
  db.promocodes.push(
    { id: id('d'), code: 'WELCOME10', type: 'PERCENT', value: 10, minOrderAmount: 0, startsAt: start, endsAt: end, totalLimit: 1000, perCustomerLimit: 1, usedCount: 0, categoryIds: [] },
    { id: id('d'), code: 'SAVE500', type: 'FIXED', value: 50000, minOrderAmount: 300000, startsAt: start, endsAt: end, totalLimit: 500, perCustomerLimit: 3, usedCount: 0, categoryIds: [] },
    { id: id('d'), code: 'AUDIO15', type: 'PERCENT', value: 15, minOrderAmount: 0, startsAt: start, endsAt: end, totalLimit: 200, perCustomerLimit: 2, usedCount: 0, categoryIds: [db.categories.find((c) => c.name === 'Headphones')!.id] },
    { id: id('d'), code: 'SPRING', type: 'PERCENT', value: 20, minOrderAmount: 0, startsAt: iso(-200), endsAt: iso(-100), totalLimit: 100, perCustomerLimit: 1, usedCount: 100, categoryIds: [] },
  );

  const statuses: Status[] = ['PAID', 'PAID', 'PAID', 'SHIPPED', 'DELIVERED', 'DELIVERED', 'EXPIRED', 'CANCELLED', 'PENDING_PAYMENT'];
  for (let i = 0; i < 90; i++) {
    const status = pick(statuses);
    const day = -Math.floor(rand() * 30);
    const createdAt = iso(day, 9 + Math.floor(rand() * 10));
    const lines = 1 + Math.floor(rand() * 3);
    const items: DOrderItem[] = [];
    for (let l = 0; l < lines; l++) {
      const variant = pick(db.variants);
      const product = db.products.find((p) => p.id === variant.productId)!;
      items.push({ id: id('i'), variantId: variant.id, sku: variant.sku, name: product.name, price: variant.price, quantity: 1 + Math.floor(rand() * 2), discount: 0, refundedQuantity: 0, restockedQuantity: 0 });
    }
    const subtotal = items.reduce((s, it) => s + it.price * it.quantity, 0);
    const code = rand() < 0.3 ? pick(['WELCOME10', 'AUDIO15']) : null;
    const discount = code ? Math.round(subtotal * (code === 'WELCOME10' ? 0.1 : 0.15)) : 0;
    const deliveryCost = pick([0, 5000, 7000]);
    const email = `buyer${1 + Math.floor(rand() * 25)}@example.com`;
    const paid = ['PAID', 'SHIPPED', 'DELIVERED'].includes(status);
    const paidAt = paid ? new Date(new Date(createdAt).getTime() + 600_000).toISOString() : null;
    const events: DOrder['events'] = [{ status: 'PENDING_PAYMENT', createdAt }];
    if (paidAt) events.push({ status: 'PAID', createdAt: paidAt });
    if (status === 'SHIPPED' || status === 'DELIVERED') events.push({ status: 'SHIPPED', createdAt: new Date(new Date(createdAt).getTime() + 86_400_000).toISOString() });
    if (status === 'DELIVERED') events.push({ status: 'DELIVERED', createdAt: new Date(new Date(createdAt).getTime() + 3 * 86_400_000).toISOString() });
    if (status === 'EXPIRED' || status === 'CANCELLED') events.push({ status, createdAt: new Date(new Date(createdAt).getTime() + 900_000).toISOString() });
    const live = status === 'PENDING_PAYMENT';
    db.orders.push({
      id: id('o'), number: ++db.orderSeq, userId: null, email, status: live ? 'EXPIRED' : status, deliveryMethod: pick(['COURIER', 'POST', 'PICKUP']),
      address: { city: pick(['Kyiv', 'Lviv', 'Odesa', 'Kharkiv']), street: `${pick(['Main', 'Park', 'River'])} St ${1 + Math.floor(rand() * 90)}` },
      discount, deliveryCost, total: subtotal - discount + deliveryCost, refundedAmount: 0,
      expiresAt: new Date(new Date(createdAt).getTime() + 900_000).toISOString(), paidAt, createdAt, accessToken: id('t'), promocode: code,
      items, events: live ? [...events, { status: 'EXPIRED', createdAt: new Date(new Date(createdAt).getTime() + 900_000).toISOString() }] : events,
      payments: paidAt ? [{ id: id('y'), status: 'SUCCEEDED', amount: subtotal - discount + deliveryCost, createdAt: paidAt }] : [], refunds: [],
    });
  }
  db.orders.sort((a, b) => b.number - a.number);
  db.orders.slice(0, 5).forEach((o, i) => { o.userId = 'u-customer'; o.email = 'customer@demo.shop'; o.address = { city: 'Kyiv', street: 'Khreshchatyk 1' }; if (i === 0) o.refunds = []; });
  return db;
}
