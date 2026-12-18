import type { Tx } from '../../infra/prisma/tx';

type Buyer = { userId: string | null; email: string };
type Used = { promocodeId: string | null } & Buyer;

async function customerOf(tx: Tx, order: Buyer) {
  if (!order.userId) return order.email;
  const user = await tx.user.findUniqueOrThrow({
    where: { id: order.userId },
    select: { email: true },
  });
  return user.email;
}

export async function consumePromocode(
  tx: Tx,
  promocodeId: string,
  email: string,
): Promise<'ok' | 'total limit' | 'customer limit'> {
  const total = await tx.$executeRaw`
    UPDATE promocodes SET used_count = used_count + 1
    WHERE id = ${promocodeId}::uuid AND used_count < total_limit
  `;
  if (total === 0) return 'total limit';

  const own = await tx.$executeRaw`
    INSERT INTO promocode_usages AS u (promocode_id, email, used_count)
    VALUES (${promocodeId}::uuid, ${email}, 1)
    ON CONFLICT (promocode_id, email)
    DO UPDATE SET used_count = u.used_count + 1
    WHERE u.used_count < (SELECT per_customer_limit FROM promocodes WHERE id = u.promocode_id)
  `;
  return own === 0 ? 'customer limit' : 'ok';
}

export async function releasePromocode(tx: Tx, order: Used) {
  if (!order.promocodeId) return;
  const customer = await customerOf(tx, order);
  await tx.$executeRaw`
    UPDATE promocodes SET used_count = used_count - 1
    WHERE id = ${order.promocodeId}::uuid AND used_count > 0
  `;
  await tx.$executeRaw`
    UPDATE promocode_usages SET used_count = used_count - 1
    WHERE promocode_id = ${order.promocodeId}::uuid AND email = ${customer} AND used_count > 0
  `;
}

export async function reclaimPromocode(tx: Tx, order: Used) {
  if (!order.promocodeId) return;
  const customer = await customerOf(tx, order);
  await tx.$executeRaw`SAVEPOINT reclaim_promocode`;
  const total = await tx.$executeRaw`
    UPDATE promocodes SET used_count = used_count + 1
    WHERE id = ${order.promocodeId}::uuid AND used_count < total_limit
  `;
  const own = await tx.$executeRaw`
    UPDATE promocode_usages u SET used_count = u.used_count + 1
    FROM promocodes p
    WHERE u.promocode_id = ${order.promocodeId}::uuid AND u.email = ${customer}
      AND p.id = u.promocode_id AND u.used_count < p.per_customer_limit
  `;
  if (total === 0 || own === 0) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT reclaim_promocode`;
  }
}
