import { randomUUID } from 'node:crypto';
import { Ctx, startApp } from './kit/app';

describe('26 retention of logs and done work', () => {
  let t: Ctx;

  beforeAll(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterAll(async () => {
    await t?.app.close();
    await t?.db.close();
  });

  async function history() {
    const orderId = await t.api.placeOrder(await t.api.createVariant(5));
    const paymentId = await t.api.startPayment(orderId);
    t.gateway.statuses.set(paymentId, 'SUCCEEDED');
    await t.api.webhook('payment.succeeded', paymentId, {
      eventId: randomUUID(),
    });
    await t.jobs.drain();
    return orderId;
  }

  it('deletes old logs and finished outbox messages and keeps recent and unfinished ones', async () => {
    await history();
    await t.db.age('webhook_events', 'received_at', 120);
    await t.db.age('payment_request_logs', 'created_at', 120);
    await t.db.age('processed_webhook_events', 'processed_at', 40);
    await t.db.age('outbox_messages', 'created_at', 40);
    t.mailer.send = () => Promise.reject(new Error('mail server down'));
    await history();
    delete (t.mailer as Partial<typeof t.mailer>).send;

    await t.jobs.cleanup();

    expect(
      await t.db.count(
        'webhook_events',
        "received_at < now() - interval '90 days'",
      ),
    ).toBe(0);
    expect(
      await t.db.count(
        'payment_request_logs',
        "created_at < now() - interval '90 days'",
      ),
    ).toBe(0);
    expect(
      await t.db.count(
        'processed_webhook_events',
        "processed_at < now() - interval '30 days'",
      ),
    ).toBe(0);
    expect(
      await t.db.count(
        'outbox_messages',
        "status = 'DONE' and created_at < now() - interval '30 days'",
      ),
    ).toBe(0);

    expect(await t.db.count('webhook_events')).toBeGreaterThan(0);
    expect(await t.db.count('processed_webhook_events')).toBeGreaterThan(0);
    expect(
      await t.db.count('outbox_messages', "status = 'PENDING'"),
    ).toBeGreaterThan(0);
  });

  it('keeps failed outbox messages for investigation', async () => {
    t.mailer.send = () =>
      Promise.reject(
        Object.assign(new Error('no such user'), { responseCode: 550 }),
      );
    await history();
    delete (t.mailer as Partial<typeof t.mailer>).send;
    await t.db.age('outbox_messages', 'created_at', 40);

    await t.jobs.cleanup();

    expect(
      await t.db.count('outbox_messages', "status = 'FAILED'"),
    ).toBeGreaterThan(0);
  });
});
