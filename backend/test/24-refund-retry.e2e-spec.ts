import { ProviderError } from '../src/infra/payments/provider-error';
import { Ctx, startApp } from './kit/app';

type Refund = { id: string; status: string; amount: number };
type View = { status: string; refundedAmount: number; refunds: Refund[] };

describe('24 retrying a failed refund', () => {
  let t: Ctx;
  let orderId: string;
  let total: number;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    orderId = await t.api.placeOrder(await t.api.createVariant(5));
    const paymentId = await t.api.startPayment(orderId);
    t.gateway.statuses.set(paymentId, 'SUCCEEDED');
    await t.api.webhook('payment.succeeded', paymentId);
    await t.jobs.drain();
    total = await t.db.orderTotal(orderId);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  const view = async () =>
    (
      await t.api.request<View>('GET', `/manager/orders/${orderId}`, {
        admin: true,
      })
    ).body;
  const retry = (refundId: string) =>
    t.api.request<Refund>(
      'POST',
      `/manager/orders/${orderId}/refunds/${refundId}/retry`,
      { admin: true, body: {} },
    );
  const providerRefuses = () => {
    t.gateway.createRefund = () =>
      Promise.reject(new ProviderError(400, 'refund rejected'));
  };
  const providerAccepts = () => {
    delete (t.gateway as Partial<typeof t.gateway>).createRefund;
  };

  async function failedCancellationRefund() {
    providerRefuses();
    const cancel = await t.api.request(
      'POST',
      `/manager/orders/${orderId}/cancel`,
      {
        admin: true,
        body: {},
      },
    );
    expect(cancel.status).toBe(200);
    await t.jobs.drain();
    const [refund] = (await view()).refunds;
    expect(refund).toMatchObject({ status: 'FAILED', amount: total });
    return refund;
  }

  it('returns the money of a cancelled order after the provider rejected the first refund', async () => {
    const failed = await failedCancellationRefund();
    providerAccepts();

    const res = await retry(failed.id);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ status: 'PENDING', amount: total });
    await t.jobs.drain();

    expect(t.gateway.refunds.size).toBe(1);
    const order = await view();
    expect(order.status).toBe('CANCELLED');
    expect(order.refunds.map((r) => r.status)).toEqual(['FAILED', 'SUCCEEDED']);
  });

  it('creates one new refund when the retry is pressed twice at the same time', async () => {
    const failed = await failedCancellationRefund();
    providerAccepts();

    const results = await Promise.all([retry(failed.id), retry(failed.id)]);

    expect(results.every((r) => r.status === 201)).toBe(true);
    expect(results[0].body.id).toBe(results[1].body.id);
    expect((await view()).refunds).toHaveLength(2);
  });

  it('does not retry a refund that has not failed', async () => {
    const failed = await failedCancellationRefund();
    providerAccepts();
    const first = await retry(failed.id);
    await t.jobs.drain();

    const again = await retry(first.body.id);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('REFUND_NOT_FAILED');
  });

  it('retries a failed refund again only after the retry itself failed', async () => {
    const failed = await failedCancellationRefund();
    const second = await retry(failed.id);
    await t.jobs.drain();
    expect((await view()).refunds.map((r) => r.status)).toEqual([
      'FAILED',
      'FAILED',
    ]);

    providerAccepts();
    expect((await retry(failed.id)).status).toBe(409);
    expect((await retry(second.body.id)).status).toBe(201);
  });

  it('answers 404 for a refund of another order', async () => {
    const failed = await failedCancellationRefund();
    const other = await t.api.placeOrder(await t.api.createVariant(1));
    const res = await t.api.request(
      'POST',
      `/manager/orders/${other}/refunds/${failed.id}/retry`,
      { admin: true, body: {} },
    );
    expect(res.status).toBe(404);
  });

  it('is not available to buyers', async () => {
    const failed = await failedCancellationRefund();
    const res = await t.api.request(
      'POST',
      `/manager/orders/${orderId}/refunds/${failed.id}/retry`,
      { body: {} },
    );
    expect(res.status).toBe(401);
  });
});
