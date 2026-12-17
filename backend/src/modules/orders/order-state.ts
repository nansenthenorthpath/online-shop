import { ConflictException } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { enqueueMail, enqueueRefund } from '../../infra/outbox/outbox';

type Tx = Prisma.TransactionClient;

export const invalidTransition = (to: OrderStatus) =>
  new ConflictException({
    code: 'INVALID_STATUS_TRANSITION',
    message: `The order cannot be moved to ${to} from its current status`,
  });

export async function lockOrder(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.order.findUnique({ where: { id }, include: { items: true } });
}

export async function reserveStock(
  tx: Tx,
  items: { variantId: string; quantity: number }[],
): Promise<boolean> {
  await tx.$executeRaw`SAVEPOINT reserve_stock`;
  for (const item of sorted(items)) {
    const updated = await tx.$executeRaw`
      UPDATE variants SET stock = stock - ${item.quantity}
      WHERE id = ${item.variantId}::uuid AND stock >= ${item.quantity}
    `;
    if (updated === 0) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT reserve_stock`;
      return false;
    }
  }
  return true;
}

export async function releaseStock(
  tx: Tx,
  items: { variantId: string; quantity: number }[],
) {
  for (const item of sorted(items)) {
    await tx.variant.update({
      where: { id: item.variantId },
      data: { stock: { increment: item.quantity } },
    });
  }
}

export async function refundedUnits(tx: Tx, orderId: string) {
  const items = await tx.refundItem.findMany({
    where: { orderItem: { orderId } },
    include: { refund: { select: { status: true } } },
  });

  const units = new Map<string, { restocked: number; kept: number }>();
  for (const item of items) {
    const line = units.get(item.orderItemId) ?? { restocked: 0, kept: 0 };
    if (item.restock) line.restocked += item.quantity;
    else if (item.refund.status !== 'FAILED') line.kept += item.quantity;
    units.set(item.orderItemId, line);
  }
  return units;
}

export async function promocodeCustomer(
  tx: Tx,
  order: { userId: string | null; email: string },
) {
  if (!order.userId) return order.email;
  const user = await tx.user.findUniqueOrThrow({
    where: { id: order.userId },
    select: { email: true },
  });
  return user.email;
}

export async function releasePromocode(
  tx: Tx,
  order: { promocodeId: string | null; userId: string | null; email: string },
) {
  if (!order.promocodeId) return;
  const customer = await promocodeCustomer(tx, order);
  await tx.$executeRaw`
    UPDATE promocodes SET used_count = used_count - 1
    WHERE id = ${order.promocodeId}::uuid AND used_count > 0
  `;
  await tx.$executeRaw`
    UPDATE promocode_usages SET used_count = used_count - 1
    WHERE promocode_id = ${order.promocodeId}::uuid AND email = ${customer} AND used_count > 0
  `;
}

export async function cancelOrder(tx: Tx, id: string, allowed: OrderStatus[]) {
  const order = await lockOrder(tx, id);
  if (!order || !allowed.includes(order.status)) {
    throw invalidTransition('CANCELLED');
  }

  const units = await refundedUnits(tx, id);
  await releaseStock(
    tx,
    order.items
      .map((line) => {
        const done = units.get(line.id);
        const gone = (done?.restocked ?? 0) + (done?.kept ?? 0);
        return { variantId: line.variantId, quantity: line.quantity - gone };
      })
      .filter((line) => line.quantity > 0),
  );
  if (order.status === 'PENDING_PAYMENT') await releasePromocode(tx, order);

  const toRefund =
    order.status === 'PAID' ? order.total - order.refundedAmount : 0;
  if (toRefund > 0) {
    const refund = await tx.refund.create({
      data: {
        orderId: id,
        amount: toRefund,
        reason: 'Order cancelled before shipping',
        idempotencyKey: `cancel:${id}`,
      },
    });
    await enqueueRefund(tx, refund.id);
  }

  await tx.order.update({
    where: { id },
    data: {
      status: 'CANCELLED',
      refundedAmount: { increment: toRefund },
      events: { create: { status: 'CANCELLED' } },
    },
  });
  await enqueueMail(tx, 'ORDER_CANCELLED', order);
}

function sorted<T extends { variantId: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.variantId.localeCompare(b.variantId));
}
