import { Pool } from 'pg';

const url = process.env.DATABASE_URL!;
if (!new URL(url).pathname.endsWith('_test')) {
  throw new Error(
    'Refusing to run e2e tests: database name must end with _test',
  );
}

const pool = new Pool({ connectionString: url, max: 5 });

async function scalar(sql: string, params: unknown[] = []): Promise<string> {
  const { rows } = await pool.query<{ v: string }>(sql, params);
  if (!rows[0]) throw new Error(`No rows for: ${sql}`);
  return rows[0].v;
}

export const db = {
  async reset() {
    const { rows } = await pool.query<{ t: string }>(
      `select quote_ident(tablename) as t from pg_tables
       where schemaname = 'public' and tablename <> '_prisma_migrations'`,
    );
    if (rows.length === 0)
      throw new Error('Test database has no tables: run migrations on it');
    await pool.query(
      `truncate ${rows.map((r) => r.t).join(', ')} restart identity cascade`,
    );
  },
  close: () => pool.end(),

  async setRole(email: string, role: 'ADMIN' | 'MANAGER') {
    await pool.query(`update users set role = $2 where email = $1`, [
      email,
      role,
    ]);
  },
  async failRefund(refundId: string, orderId: string) {
    await pool.query(`update refunds set status = 'FAILED' where id = $1`, [
      refundId,
    ]);
    await pool.query(
      `update orders set refunded_amount = 0, status = 'PAID' where id = $1`,
      [orderId],
    );
  },
  stockOf: async (variantId: string) =>
    Number(
      await scalar(`select stock as v from variants where id = $1`, [
        variantId,
      ]),
    ),
  orderStatus: (id: string) =>
    scalar(`select status as v from orders where id = $1`, [id]),
  orderTotal: async (id: string) =>
    Number(await scalar(`select total as v from orders where id = $1`, [id])),
  ordersCount: async () =>
    Number(await scalar(`select count(*) as v from orders`)),
  discountedOrdersCount: async () =>
    Number(await scalar(`select count(*) as v from orders where discount > 0`)),
  distinctOrderNumbers: async () =>
    Number(await scalar(`select count(distinct number) as v from orders`)),
  refundedSum: async (orderId: string) =>
    Number(
      await scalar(
        `select coalesce(sum(amount), 0) as v from refunds where order_id = $1 and status <> 'FAILED'`,
        [orderId],
      ),
    ),
  async orderAmounts(orderId: string) {
    const { rows } = await pool.query<{
      total: string;
      delivery: string;
      discount: string;
      items: string;
    }>(
      `select o.total, o.delivery_cost as delivery, o.discount,
              coalesce(sum(i.price * i.quantity - i.discount), 0) as items
       from orders o join order_items i on i.order_id = o.id
       where o.id = $1 group by o.id`,
      [orderId],
    );
    const r = rows[0];
    if (!r) throw new Error(`No order with items: ${orderId}`);
    return {
      total: Number(r.total),
      delivery: Number(r.delivery),
      discount: Number(r.discount),
      items: Number(r.items),
    };
  },
  activePaymentsCount: async (orderId: string) =>
    Number(
      await scalar(
        `select count(*) as v from payments where order_id = $1 and status <> 'FAILED' and not is_duplicate`,
        [orderId],
      ),
    ),
  paymentsCount: async (orderId: string) =>
    Number(
      await scalar(`select count(*) as v from payments where order_id = $1`, [
        orderId,
      ]),
    ),
  idleInTransactionCount: async () =>
    Number(
      await scalar(
        `select count(*) as v from pg_stat_activity
         where datname = current_database() and pid <> pg_backend_pid()
           and state like 'idle in transaction%'`,
      ),
    ),
  async outbox(type: 'mail' | 'refund') {
    const { rows } = await pool.query<{
      id: string;
      status: string;
      attempts: number;
      last_error: string | null;
      payload: Record<string, string>;
    }>(
      `select id, status, attempts, last_error, payload from outbox_messages
       where type = $1 order by created_at`,
      [type],
    );
    return rows;
  },
  async setOutboxAttempts(attempts: number) {
    await pool.query(`update outbox_messages set attempts = $1`, [attempts]);
  },
  async expireLeases() {
    await pool.query(
      `update outbox_messages set locked_until = now() - interval '1 second'
       where status = 'PROCESSING'`,
    );
  },
  async makePaymentsOld(minutes: number) {
    await pool.query(
      `update payments set created_at = now() - make_interval(mins => $1)`,
      [minutes],
    );
  },
  async nextCheckInSeconds() {
    return Number(
      await scalar(
        `select max(extract(epoch from next_check_at - now())) as v from payments`,
      ),
    );
  },
  async makePaymentsDue() {
    await pool.query(
      `update payments set next_check_at = now() - interval '1 second'`,
    );
  },
  async webhookBodiesOf(result: string) {
    const { rows } = await pool.query<{ body: string | null }>(
      `select body from webhook_events where result = $1`,
      [result],
    );
    return rows.map((row) => row.body);
  },
  async forceStatus(orderId: string, status: string) {
    try {
      await pool.query(`update orders set status = $2 where id = $1`, [
        orderId,
        status,
      ]);
      return 'updated';
    } catch (error) {
      return (error as { code?: string }).code;
    }
  },
  async age(table: string, column: string, days: number) {
    await pool.query(
      `update ${table} set ${column} = now() - make_interval(days => $1)`,
      [days],
    );
  },
  count: async (table: string, where = 'true') =>
    Number(await scalar(`select count(*) as v from ${table} where ${where}`)),
  usersCount: async () =>
    Number(await scalar(`select count(*) as v from users`)),
  webhookLogCount: async () =>
    Number(await scalar(`select count(*) as v from webhook_events`)),
  async makeReservationOverdue(orderId: string) {
    await pool.query(
      `update orders set expires_at = now() - interval '1 second' where id = $1`,
      [orderId],
    );
  },
};
