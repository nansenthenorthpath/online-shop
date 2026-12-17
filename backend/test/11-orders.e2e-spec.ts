import { Ctx, startApp } from './kit/app';

type View = {
  status: string;
  refundedAmount: number;
  events: { status: string }[];
};

describe('11 order lifecycle', () => {
  let t: Ctx;
  let variantId: string;
  let id: string;
  let token: string;

  beforeEach(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    variantId = await t.api.createVariant(3);
    const res = await t.api.request<{ id: string; accessToken: string }>(
      'POST',
      '/orders',
      {
        body: {
          cartId: await t.api.cartWith(variantId),
          email: 'buyer@test.local',
          deliveryMethod: 'PICKUP',
          address: { city: 'Kyiv', street: 'Khreshchatyk 1' },
        },
      },
    );
    expect(res.status).toBe(201);
    ({ id, accessToken: token } = res.body);
  });
  afterEach(() => t?.app.close());
  afterAll(() => t?.db.close());

  const cancel = () =>
    t.api.request<View>('POST', `/orders/${id}/cancel?token=${token}`);
  const move = (status: string) =>
    t.api.request<View>('POST', `/manager/orders/${id}/status`, {
      admin: true,
      body: { status },
    });

  it('is visible only with the link token', async () => {
    expect((await t.api.request('GET', `/orders/${id}`)).status).toBe(404);
    expect(
      (await t.api.request('GET', `/orders/${id}?token=wrong`)).status,
    ).toBe(404);
    expect(
      (await t.api.request('GET', `/orders/${id}?token=${token}`)).status,
    ).toBe(200);
  });

  it('releases the stock when the buyer cancels before paying', async () => {
    expect(await t.db.stockOf(variantId)).toBe(2);
    const res = await cancel();

    expect(res.status).toBe(200);
    expect(res.body.events.map((e) => e.status)).toEqual([
      'PENDING_PAYMENT',
      'CANCELLED',
    ]);
    expect(await t.db.stockOf(variantId)).toBe(3);
  });

  it('does not release the stock twice', async () => {
    const results = await Promise.all([cancel(), cancel()]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await t.db.stockOf(variantId)).toBe(3);
  });

  it.each(['SHIPPED', 'DELIVERED'])(
    'refuses %s for an unpaid order',
    async (status) => {
      const res = await move(status);

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('INVALID_STATUS_TRANSITION');
    },
  );
});
