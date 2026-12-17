import { Prisma } from '@prisma/client';
import type { MailType } from '../mail/mailer';

type Tx = Prisma.TransactionClient;

export type OutboxJob =
  | { type: 'mail'; payload: { type: MailType; to: string; orderId: string } }
  | { type: 'refund'; payload: { refundId: string } };

async function enqueue(tx: Tx, dedupeKey: string, job: OutboxJob) {
  await tx.outboxMessage.createMany({
    data: [{ dedupeKey, type: job.type, payload: job.payload }],
    skipDuplicates: true,
  });
}

export function enqueueMail(
  tx: Tx,
  type: MailType,
  order: { id: string; email: string },
  suffix = '',
) {
  return enqueue(tx, `mail:${type}:${order.id}${suffix}`, {
    type: 'mail',
    payload: { type, to: order.email, orderId: order.id },
  });
}

export function enqueueRefund(tx: Tx, refundId: string) {
  return enqueue(tx, `refund:${refundId}`, {
    type: 'refund',
    payload: { refundId },
  });
}
