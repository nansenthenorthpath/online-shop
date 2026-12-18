import { MAX_ATTEMPTS } from '../src/infra/outbox/delivery-policy';
import { ProviderError } from '../src/infra/payments/provider-error';
import { Ctx, startApp } from './kit/app';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('18 outbox', () => {
  let t: Ctx;
  let orderId: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    orderId = await t.api.placeOrder(await t.api.createVariant(5));
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  async function paid() {
    const paymentId = await t.api.startPayment(orderId);
    t.gateway.statuses.set(paymentId, 'SUCCEEDED');
    await t.api.webhook('payment.succeeded', paymentId);
    await t.jobs.drain();
    return t.db.orderTotal(orderId);
  }

  describe('sending', () => {
    it('holds no database transaction open while an email is being sent', async () => {
      let release = () => {};
      const hang = new Promise<void>((resolve) => (release = resolve));
      t.mailer.send = async (mail) => {
        await hang;
        t.mailer.sent.push(mail);
      };

      const run = t.jobs.drain();
      await sleep(600);
      const open = await t.db.idleInTransactionCount();
      release();
      await run;

      expect(open).toBe(0);
    });

    it('delivers every email once when three workers run at the same time', async () => {
      const variantId = await t.api.createVariant(20);
      const orders = [orderId];
      for (let i = 0; i < 7; i++)
        orders.push(await t.api.placeOrder(variantId));
      t.mailer.send = async (mail) => {
        await sleep(50);
        t.mailer.sent.push(mail);
      };

      await Promise.all([t.jobs.drain(), t.jobs.drain(), t.jobs.drain()]);

      for (const id of orders)
        expect(t.mailer.count('ORDER_CREATED', id)).toBe(1);
      expect(await t.db.count('outbox_messages', "status <> 'DONE'")).toBe(0);
    });

    it('does not send an email again within its lease after a timeout', async () => {
      t.mailer.send = async (mail) => {
        await sleep(2500);
        t.mailer.sent.push(mail);
      };

      await t.jobs.drain();
      await sleep(1500);
      await t.jobs.drain();
      await sleep(2800);

      expect(t.mailer.count('ORDER_CREATED', orderId)).toBe(1);
    });

    it('retries a timed-out email once its lease has run out', async () => {
      let calls = 0;
      t.mailer.send = async (mail) => {
        calls++;
        if (calls === 1) await sleep(5000);
        else t.mailer.sent.push(mail);
      };

      await t.jobs.drain();
      await t.db.expireLeases();
      await t.jobs.drain();

      expect(t.mailer.count('ORDER_CREATED', orderId)).toBe(1);
    });

    it('gives up at once on a mailbox the server rejects for good', async () => {
      t.mailer.send = () =>
        Promise.reject(
          Object.assign(new Error('no such user'), { responseCode: 550 }),
        );

      await t.jobs.drain();
      await t.jobs.drain();

      const [message] = await t.db.outbox('mail');
      expect(message).toMatchObject({ status: 'FAILED', attempts: 1 });
      expect(message.last_error).toMatch(/no such user/);
    });

    it('keeps retrying a mail server that is only temporarily down', async () => {
      t.mailer.send = () => Promise.reject(new Error('connection refused'));
      await t.jobs.drain();
      await t.jobs.drain();
      expect((await t.db.outbox('mail'))[0]).toMatchObject({
        status: 'PENDING',
        attempts: 2,
      });

      delete (t.mailer as Partial<typeof t.mailer>).send;
      await t.jobs.drain();
      expect(t.mailer.count('ORDER_CREATED', orderId)).toBe(1);
      expect((await t.db.outbox('mail'))[0].status).toBe('DONE');
    });

    it('stops after the last allowed attempt', async () => {
      t.mailer.send = () => Promise.reject(new Error('connection refused'));
      await t.db.setOutboxAttempts(MAX_ATTEMPTS - 1);

      await t.jobs.drain();

      expect((await t.db.outbox('mail'))[0].status).toBe('FAILED');
    });
  });

  describe('refunds', () => {
    let total: number;

    beforeEach(async () => {
      total = await paid();
    });

    const refund = (amount = total) => t.api.refund(orderId, amount);
    const view = () =>
      t.api.request<{ status: string; refundedAmount: number }>(
        'GET',
        `/manager/orders/${orderId}`,
        { admin: true },
      );

    it('puts the refund id in the email so it can quote the right reason', async () => {
      const made = await refund(1000);
      const id = (made.body as { id: string }).id;
      await t.jobs.drain();

      const mails = await t.db.outbox('mail');
      expect(mails.some((m) => m.payload.refundId === id)).toBe(true);
    });

    it('fails the refund for good when the provider refuses it', async () => {
      t.gateway.createRefund = () =>
        Promise.reject(new ProviderError(400, 'amount is not allowed'));
      const made = await refund();
      expect(made.status).toBe(201);

      await t.jobs.drain();

      const [message] = await t.db.outbox('refund');
      expect(message).toMatchObject({ status: 'FAILED', attempts: 1 });
      expect(await t.db.refundedSum(orderId)).toBe(0);
      const order = (await view()).body;
      expect(order).toMatchObject({ status: 'PAID', refundedAmount: 0 });
    });

    it('retries a refund when the provider has an outage', async () => {
      t.gateway.createRefund = () =>
        Promise.reject(new ProviderError(503, 'unavailable'));
      await refund();

      await t.jobs.drain();
      const [waiting] = await t.db.outbox('refund');
      expect(waiting).toMatchObject({ status: 'PENDING', attempts: 1 });
      expect(await t.db.refundedSum(orderId)).toBe(total);

      delete (t.gateway as Partial<typeof t.gateway>).createRefund;
      await t.jobs.drain();
      expect(t.gateway.refunds.size).toBe(1);
      expect((await t.db.outbox('refund'))[0].status).toBe('DONE');
    });

    it('fails the refund after the last allowed attempt', async () => {
      t.gateway.createRefund = () =>
        Promise.reject(new ProviderError(503, 'unavailable'));
      await refund();
      await t.db.setOutboxAttempts(MAX_ATTEMPTS - 1);

      await t.jobs.drain();

      expect((await t.db.outbox('refund'))[0].status).toBe('FAILED');
      expect(await t.db.refundedSum(orderId)).toBe(0);
    });
  });
});
