import { Ctx, startApp } from './kit/app';

describe('13 dates', () => {
  let t: Ctx;
  let n = 0;

  beforeAll(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
  });
  afterAll(async () => {
    await t?.app.close();
    await t?.db.close();
  });

  const promocode = (startsAt: string) =>
    t.api.request('POST', '/admin/promocodes', {
      admin: true,
      body: {
        code: `DATE${++n}`,
        type: 'FIXED',
        value: 100,
        minOrderAmount: 0,
        startsAt,
        endsAt: '2030-01-01',
        totalLimit: 5,
        perCustomerLimit: 1,
      },
    });
  const get = (path: string) => t.api.request('GET', path, { admin: true });

  it.each(['2027-02-30', '2027-02-29', '2027-13-45', '2027-02-30T10:00:00Z'])(
    'rejects a promocode starting on %s',
    async (date) => {
      expect((await promocode(date)).status).toBe(400);
    },
  );

  it.each(['2028-02-29', '2027-03-05', new Date().toISOString()])(
    'accepts a promocode starting on %s',
    async (date) => {
      expect((await promocode(date)).status).toBe(201);
    },
  );

  it.each(['from=2027-02-30', 'to=2027-04-31'])(
    'rejects %s in reports and in the order list',
    async (query) => {
      expect((await get(`/admin/reports/sales?${query}`)).status).toBe(400);
      expect((await get(`/manager/orders?${query}`)).status).toBe(400);
    },
  );

  it('accepts real dates in reports and in the order list', async () => {
    const query = 'from=2027-03-01&to=2027-03-05';
    expect((await get(`/admin/reports/sales?${query}`)).status).toBe(200);
    expect((await get(`/manager/orders?${query}`)).status).toBe(200);
  });
});
