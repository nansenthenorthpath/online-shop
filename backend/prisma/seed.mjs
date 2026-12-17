import { PrismaClient } from '@prisma/client';
import { hashSync } from 'bcryptjs';

const prisma = new PrismaClient();
const ORDERS = Number(process.env.SEED_ORDERS ?? 100_000);
const password = hashSync(process.env.SEED_PASSWORD ?? 'password123', 10);

const statements = [
  `INSERT INTO categories (id, name)
   SELECT gen_random_uuid(), 'Category ' || n FROM generate_series(1, 20) n
   ON CONFLICT DO NOTHING`,

  `INSERT INTO users (id, email, password_hash, role)
   VALUES (gen_random_uuid(), 'admin@shop.local', '${password}', 'ADMIN'),
          (gen_random_uuid(), 'manager@shop.local', '${password}', 'MANAGER'),
          (gen_random_uuid(), 'customer@shop.local', '${password}', 'CUSTOMER')
   ON CONFLICT DO NOTHING`,

  `INSERT INTO users (id, email, password_hash)
   SELECT gen_random_uuid(), 'customer' || n || '@shop.local', '${password}'
   FROM generate_series(1, 1000) n
   ON CONFLICT DO NOTHING`,

  `CREATE TEMP TABLE seed_products ON COMMIT DROP AS
   SELECT n, gen_random_uuid() AS id FROM generate_series(1, 500) n`,

  `INSERT INTO products (id, name, description, category_id)
   SELECT p.id, 'Product ' || p.n, 'Description of product ' || p.n, c.id
   FROM seed_products p
   JOIN categories c ON c.name = 'Category ' || (p.n % 20 + 1)`,

  `INSERT INTO variants (id, product_id, sku, attributes, price, stock)
   SELECT gen_random_uuid(), p.id, 'SKU-' || p.n || '-' || v,
          jsonb_build_object('size', (ARRAY['S','M','L','XL','XXL'])[1 + v % 5],
                             'color', (ARRAY['black','white','red'])[1 + v % 3]),
          10000 + floor(random() * 490000)::int, floor(random() * 200)::int
   FROM seed_products p, generate_series(1, 1 + p.n % 10) v`,

  `INSERT INTO promocodes (id, code, type, value, starts_at, ends_at, total_limit, per_customer_limit)
   SELECT gen_random_uuid(), 'PROMO' || n,
          (CASE WHEN n % 2 = 0 THEN 'PERCENT' ELSE 'FIXED' END)::"PromocodeType",
          CASE WHEN n % 2 = 0 THEN n + 5 ELSE n * 1000 END,
          now() - interval '1 year', now() + interval '1 year', 1000000, 1000
   FROM generate_series(1, 10) n`,

  `CREATE TEMP TABLE seed_variants ON COMMIT DROP AS
   SELECT row_number() OVER (ORDER BY id) AS n, id, price FROM variants`,

  `CREATE TEMP TABLE seed_promos ON COMMIT DROP AS
   SELECT row_number() OVER (ORDER BY code) AS n, id FROM promocodes`,

  `CREATE TEMP TABLE seed_draft ON COMMIT DROP AS
   SELECT gen_random_uuid() AS id,
          now() - random() * interval '365 days' AS created_at,
          random() AS r,
          1 + floor(random() * (SELECT count(*) FROM seed_variants))::bigint AS variant_n,
          1 + floor(random() * 3)::int AS quantity,
          CASE WHEN random() < 0.15 THEN 1 + floor(random() * 10)::bigint END AS promo_n,
          1 + floor(random() * 1000)::int AS customer_n
   FROM generate_series(1, ${ORDERS})`,

  `CREATE TEMP TABLE seed_orders ON COMMIT DROP AS
   SELECT d.id, d.created_at, d.quantity, v.id AS variant_id, v.price,
          p.id AS promocode_id,
          CASE WHEN p.id IS NULL THEN 0 ELSE v.price * d.quantity / 10 END AS discount,
          'customer' || d.customer_n || '@shop.local' AS email,
          (CASE WHEN d.r < 0.50 THEN 'DELIVERED'
                WHEN d.r < 0.65 THEN 'SHIPPED'
                WHEN d.r < 0.80 THEN 'PAID'
                WHEN d.r < 0.90 THEN 'EXPIRED'
                WHEN d.r < 0.96 THEN 'CANCELLED'
                ELSE 'REFUNDED' END)::"OrderStatus" AS status
   FROM seed_draft d
   JOIN seed_variants v ON v.n = d.variant_n
   LEFT JOIN seed_promos p ON p.n = d.promo_n`,

  `INSERT INTO orders (id, user_id, email, status, delivery_method, address, discount, delivery_cost, total,
                       refunded_amount, promocode_id, idempotency_key, expires_at, paid_at, created_at)
   SELECT o.id, u.id, o.email, o.status, 'POST', '{"city":"Kyiv","street":"Khreshchatyk 1"}',
          o.discount, 5000, o.price * o.quantity - o.discount + 5000,
          CASE WHEN o.status = 'REFUNDED' THEN o.price * o.quantity - o.discount + 5000 ELSE 0 END,
          o.promocode_id, 'seed:' || o.id, o.created_at + interval '15 minutes',
          CASE WHEN o.status IN ('PAID','SHIPPED','DELIVERED','REFUNDED') THEN o.created_at + interval '5 minutes' END,
          o.created_at
   FROM seed_orders o
   JOIN users u ON u.email = o.email
   ORDER BY o.created_at`,

  `INSERT INTO order_items (id, order_id, variant_id, price, quantity, discount)
   SELECT gen_random_uuid(), id, variant_id, price, quantity, discount FROM seed_orders`,

  `INSERT INTO order_events (id, order_id, status, created_at)
   SELECT gen_random_uuid(), id, 'PENDING_PAYMENT'::"OrderStatus", created_at FROM seed_orders
   UNION ALL
   SELECT gen_random_uuid(), id, status, created_at + interval '1 hour' FROM seed_orders`,

  `INSERT INTO payments (id, order_id, amount, status, provider_id, idempotency_key, created_at)
   SELECT gen_random_uuid(), o.id, o.total,
          (CASE WHEN o.paid_at IS NULL THEN 'FAILED' ELSE 'SUCCEEDED' END)::"PaymentStatus",
          'seed_pay_' || o.id, 'seed:' || o.id, o.created_at + interval '2 minutes'
   FROM orders o`,

  `INSERT INTO refunds (id, order_id, amount, reason, status, idempotency_key, created_at)
   SELECT gen_random_uuid(), id, total, 'Seeded refund', 'SUCCEEDED', 'seed:' || id, created_at + interval '3 days'
   FROM orders WHERE status = 'REFUNDED'`,

  `UPDATE promocodes p SET used_count = s.uses
   FROM (SELECT promocode_id, count(*) AS uses FROM orders
         WHERE promocode_id IS NOT NULL AND status NOT IN ('EXPIRED','CANCELLED')
         GROUP BY 1) s
   WHERE s.promocode_id = p.id`,

  `INSERT INTO promocode_usages (promocode_id, email, used_count, max_uses)
   SELECT o.promocode_id, o.email, count(*), p.per_customer_limit
   FROM orders o
   JOIN promocodes p ON p.id = o.promocode_id
   WHERE o.status NOT IN ('EXPIRED','CANCELLED')
   GROUP BY o.promocode_id, o.email, p.per_customer_limit`,
];

try {
  if ((await prisma.order.count()) > 0 || (await prisma.product.count()) > 0) {
    console.log('The database already has products or orders, skipping the seed.');
  } else {
    const started = Date.now();
    await prisma.$transaction(
      async (tx) => {
        for (const sql of statements) await tx.$executeRawUnsafe(sql);
      },
      { timeout: 600_000 },
    );
    await prisma.$executeRawUnsafe('ANALYZE');
    console.log(`Seeded ${ORDERS} orders in ${((Date.now() - started) / 1000).toFixed(1)} s`);
  }
} finally {
  await prisma.$disconnect();
}
