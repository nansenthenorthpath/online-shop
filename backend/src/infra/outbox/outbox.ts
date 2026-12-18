import type { MailJob, MailType } from '../mail/mailer';
import type { Tx } from '../prisma/tx';

export type OutboxJob =
  | { type: 'mail'; payload: MailJob }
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
  refundId?: string,
) {
  return enqueue(
    tx,
    `mail:${type}:${order.id}${refundId ? `:${refundId}` : ''}`,
    {
      type: 'mail',
      payload: {
        type,
        to: order.email,
        orderId: order.id,
        ...(refundId && { refundId }),
      },
    },
  );
}

export function enqueueRefund(tx: Tx, refundId: string) {
  return enqueue(tx, `refund:${refundId}`, {
    type: 'refund',
    payload: { refundId },
  });
}
