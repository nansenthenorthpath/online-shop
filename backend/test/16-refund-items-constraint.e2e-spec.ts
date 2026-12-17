import { PrismaService } from '../src/infra/prisma/prisma.service';
import { Ctx, startApp } from './kit/app';

describe('16 refund items constraint', () => {
  let t: Ctx;
  let prisma: PrismaService;
  let refundId: string;
  let ownItem: string;
  let foreignItem: string;

  beforeAll(async () => {
    t = await startApp();
    await t.api.loginAsAdmin();
    prisma = t.app.get(PrismaService, { strict: false });
    const variantId = await t.api.createVariant(5);
    const orderId = await t.api.placeOrder(variantId);
    const otherId = await t.api.placeOrder(variantId);
    const itemOf = async (id: string) =>
      (await prisma.orderItem.findFirstOrThrow({ where: { orderId: id } })).id;
    ownItem = await itemOf(orderId);
    foreignItem = await itemOf(otherId);
    refundId = (
      await prisma.refund.create({
        data: { orderId, amount: 1, reason: 'test', idempotencyKey: 'trigger' },
      })
    ).id;
  });
  afterAll(async () => {
    await t?.app.close();
    await t?.db.close();
  });

  const insert = (orderItemId: string) =>
    prisma.refundItem.create({ data: { refundId, orderItemId, quantity: 1 } });

  it('accepts a line of the refunded order', async () => {
    await expect(insert(ownItem)).resolves.toMatchObject({ quantity: 1 });
  });

  it('rejects a line of another order', async () => {
    await expect(insert(foreignItem)).rejects.toThrow(/does not belong/);
  });

  it('rejects moving an existing line to another order', async () => {
    await expect(
      prisma.refundItem.updateMany({
        where: { refundId },
        data: { orderItemId: foreignItem },
      }),
    ).rejects.toThrow(/does not belong/);
  });
});
