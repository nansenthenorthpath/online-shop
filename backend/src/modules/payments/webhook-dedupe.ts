import type { Tx } from '../../infra/prisma/tx';

export async function claimWebhookEvent(tx: Tx, eventId: string) {
  const { count } = await tx.processedWebhookEvent.createMany({
    data: [{ eventId }],
    skipDuplicates: true,
  });
  return count === 1;
}
