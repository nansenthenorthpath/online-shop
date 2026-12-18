import { ConflictException } from '@nestjs/common';
import { OrderStatus } from '@prisma/client';
import { enqueueMail, enqueueRefund } from '../../infra/outbox/outbox';
import { releasePromocode } from '../promocodes/promocode-usage';
import type { Tx } from '../../infra/prisma/tx';

export const invalidTransition = (to: OrderStatus) =>
  new ConflictException({
    code: 'INVALID_STATUS_TRANSITION',
    message: `The order cannot be moved to ${to} from its current status`,
  });

export async function lockOrder(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.order.findUnique({ where: { id }, include: { items: true } });
}

type StockLine = { variantId: string; quantity: number };

export async function takeStock(
  tx: Tx,
  items: StockLine[],
): Promise<
  | { taken: true; prices: Map<string, number> }
  | { taken: false; variantId: string }
> {
  const prices = new Map<string, number>();
  for (const item of sorted(items)) {
    const rows = await tx.$queryRaw<{ price: number }[]>`
      UPDATE variants SET stock = stock - ${item.quantity}
      WHERE id = ${item.variantId}::uuid AND stock >= ${item.quantity}
      RETURNING price
    `;
    if (rows.length === 0) return { taken: false, variantId: item.variantId };
    prices.set(item.variantId, rows[0].price);
  }
  return { taken: true, prices };
}

export async function reserveStock(tx: Tx, items: StockLine[]) {
  await tx.$executeRaw`SAVEPOINT reserve_stock`;
  const result = await takeStock(tx, items);
  if (!result.taken) {
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT reserve_stock`;
  }
  return result.taken;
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

type RefundedItem = {
  quantity: number;
  restock: boolean;
  refund: { status: string };
};

export function tallyUnits(items: RefundedItem[]) {
  const tally = { refunded: 0, restocked: 0, kept: 0 };
  for (const item of items) {
    if (item.restock) tally.restocked += item.quantity;
    if (item.refund.status === 'FAILED') continue;
    tally.refunded += item.quantity;
    if (!item.restock) tally.kept += item.quantity;
  }
  return tally;
}

export async function refundedUnits(tx: Tx, orderId: string) {
  const items = await tx.refundItem.findMany({
    where: { orderItem: { orderId } },
    include: { refund: { select: { status: true } } },
  });

  const byLine = new Map<string, RefundedItem[]>();
  for (const item of items) {
    byLine.set(item.orderItemId, [
      ...(byLine.get(item.orderItemId) ?? []),
      item,
    ]);
  }
  return new Map(
    [...byLine].map(([lineId, lines]) => [lineId, tallyUnits(lines)]),
  );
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
