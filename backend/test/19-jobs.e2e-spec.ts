import { Ctx, startApp } from './kit/app';

describe('19 background jobs', () => {
  let t: Ctx;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  describe('expiring orders', () => {
    it('keeps expiring the other orders when one of them cannot be released', async () => {
      const crowded = await t.api.createVariant(10);
      const normal = await t.api.createVariant(10);
      const stuck = await t.api.placeOrder(crowded);
      const next = await t.api.placeOrder(normal);
      const raise = await t.api.request('PATCH', `/admin/variants/${crowded}`, {
        admin: true,
        body: { stock: 2147483647, expectedStock: 9 },
      });
      expect(raise.status).toBe(200);
      await t.db.makeReservationOverdue(stuck);
      await t.db.makeReservationOverdue(next);

      await t.jobs.expireOrders();

      expect(await t.db.orderStatus(next)).toBe('EXPIRED');
      expect(await t.db.orderStatus(stuck)).toBe('PENDING_PAYMENT');
    });
  });

  describe('reconciling payments', () => {
    async function pending(count: number) {
      const variantId = await t.api.createVariant(count + 5);
      const orders: { orderId: string; paymentId: string }[] = [];
      for (let i = 0; i < count; i++) {
        const orderId = await t.api.placeOrder(variantId);
        orders.push({ orderId, paymentId: await t.api.startPayment(orderId) });
      }
      return orders;
    }

    it('asks the provider about several payments at the same time', async () => {
      await pending(20);
      t.gateway.statusDelayMs = 150;

      const started = Date.now();
      await t.jobs.reconcilePayments();
      const took = Date.now() - started;

      expect(t.gateway.statusChecks).toBe(20);
      expect(t.gateway.maxStatusChecksInFlight).toBeGreaterThan(1);
      expect(took).toBeLessThan(2000);
    });

    it('asks about each payment once when two runs overlap', async () => {
      await pending(20);
      t.gateway.statusDelayMs = 100;

      await Promise.all([
        t.jobs.reconcilePayments(),
        t.jobs.reconcilePayments(),
      ]);

      expect(t.gateway.statusChecks).toBe(20);
    });

    it('does not ask again before the next check is due, and waits longer for old payments', async () => {
      await pending(2);

      await t.jobs.reconcilePayments();
      await t.jobs.reconcilePayments();
      expect(t.gateway.statusChecks).toBe(2);

      const nextCheck = () => t.db.nextCheckInSeconds();
      const fresh = await nextCheck();
      expect(fresh).toBeGreaterThan(20);
      expect(fresh).toBeLessThanOrEqual(30);

      await t.db.makePaymentsOld(120);
      await t.db.makePaymentsDue();
      await t.jobs.reconcilePayments();
      const old = await nextCheck();
      expect(old).toBeGreaterThan(5 * 60);
      expect(old).toBeLessThanOrEqual(8 * 60);
    });

    it('still refunds a payment whose webhook was lost after the order was cancelled', async () => {
      const [{ orderId, paymentId }] = await pending(1);
      const cancel = await t.api.request(
        'POST',
        `/orders/${orderId}/cancel?token=${t.api.tokenOf(orderId)}`,
      );
      expect(cancel.status).toBe(200);
      t.gateway.statuses.set(paymentId, 'SUCCEEDED');

      await t.jobs.reconcilePayments();
      await t.jobs.drain();

      expect(t.gateway.refunds.size).toBe(1);
    });

    it('marks an order paid when the webhook was lost', async () => {
      const [{ orderId, paymentId }] = await pending(1);
      t.gateway.statuses.set(paymentId, 'SUCCEEDED');

      await t.jobs.reconcilePayments();

      expect(await t.db.orderStatus(orderId)).toBe('PAID');
    });
  });
});
