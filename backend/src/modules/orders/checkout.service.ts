import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { enqueueMail } from '../../infra/outbox/outbox';
import { PrismaService } from '../../infra/prisma/prisma.service';
import type { AuthUser } from '../../shared/auth/auth.types';
import { Semaphore } from '../../shared/concurrency/semaphore';
import { PromocodesService } from '../promocodes/promocodes.service';
import { calculateTotals } from './calculate-totals';
import { CheckoutDto, DELIVERY_COSTS } from './dto/checkout.dto';

type Tx = Prisma.TransactionClient;

const conflict = (code: string, message: string, details?: unknown) =>
  new ConflictException({ code, message, details });

@Injectable()
export class CheckoutService {
  private readonly slots = new Semaphore(5);

  constructor(
    private readonly prisma: PrismaService,
    private readonly promocodes: PromocodesService,
  ) {}

  async checkout(dto: CheckoutDto, key: string, user?: AuthUser) {
    const email = (dto.email ?? user?.email)?.toLowerCase();
    if (!email) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'email is required for guest checkout',
      });
    }

    const existing = await this.findByKey(key, email);
    if (existing) return existing;

    try {
      return await this.slots.run(async () => {
        await this.failFastIfSoldOut(dto.cartId);
        return this.prisma.$transaction(
          (tx) => this.place(tx, dto, key, email, user),
          { maxWait: 10_000, timeout: 15_000 },
        );
      });
    } catch (error) {
      const replay = await this.findByKey(key, email);
      if (replay) return replay;
      throw error;
    }
  }

  private async failFastIfSoldOut(cartId: string) {
    const items = await this.prisma.cartItem.findMany({
      where: { cartId },
      include: { variant: { select: { stock: true } } },
    });
    const short = items.find((item) => item.variant.stock < item.quantity);
    if (short) throw this.outOfStock(short.variantId);
  }

  private async place(
    tx: Tx,
    dto: CheckoutDto,
    key: string,
    email: string,
    user?: AuthUser,
  ) {
    await tx.$queryRaw`SELECT id FROM carts WHERE id = ${dto.cartId}::uuid FOR UPDATE`;
    const cart = await tx.cart.findUnique({
      where: { id: dto.cartId },
      include: {
        items: {
          orderBy: { variantId: 'asc' },
          include: {
            variant: { include: { product: { select: { categoryId: true } } } },
          },
        },
      },
    });
    if (!cart) throw new NotFoundException('Cart not found');
    if (cart.userId && cart.userId !== user?.id) throw new ForbiddenException();
    if (cart.items.length === 0) throw conflict('CART_EMPTY', 'Cart is empty');

    const lines: {
      variantId: string;
      quantity: number;
      price: number;
      categoryId: string;
    }[] = [];
    for (const item of cart.items) {
      const rows = await tx.$queryRaw<{ price: number }[]>`
        UPDATE variants SET stock = stock - ${item.quantity}
        WHERE id = ${item.variantId}::uuid AND stock >= ${item.quantity}
        RETURNING price
      `;
      if (rows.length === 0) throw this.outOfStock(item.variantId);
      if (rows[0].price !== item.priceWhenAdded) {
        throw conflict('PRICE_CHANGED', 'The price has changed', {
          variantId: item.variantId,
          oldPrice: item.priceWhenAdded,
          newPrice: rows[0].price,
        });
      }
      lines.push({
        variantId: item.variantId,
        quantity: item.quantity,
        price: rows[0].price,
        categoryId: item.variant.product.categoryId,
      });
    }

    let discount = 0;
    let lineDiscounts = lines.map(() => 0);
    if (cart.promocodeId) {
      const promocode = await tx.promocode.findUniqueOrThrow({
        where: { id: cart.promocodeId },
        include: { categories: { include: { category: true } } },
      });
      ({ discount, lineDiscounts } = this.promocodes.evaluate(
        promocode,
        lines.map((line) => ({
          categoryId: line.categoryId,
          lineTotal: line.price * line.quantity,
        })),
      ));
      await this.consumePromocode(tx, promocode, user?.email ?? email);
    }

    const totals = calculateTotals({
      lines,
      discount,
      delivery: DELIVERY_COSTS[dto.deliveryMethod],
    });

    const [clock] = await tx.$queryRaw<{ expires: Date }[]>`
      SELECT now() + interval '15 minutes' AS expires
    `;
    const order = await tx.order.create({
      data: {
        userId: user?.id,
        email,
        deliveryMethod: dto.deliveryMethod,
        address: { city: dto.address.city, street: dto.address.street },
        discount: totals.discount,
        deliveryCost: totals.delivery,
        total: totals.total,
        promocodeId: cart.promocodeId,
        idempotencyKey: key,
        expiresAt: clock.expires,
        items: {
          create: lines.map(({ variantId, quantity, price }, index) => ({
            variantId,
            quantity,
            price,
            discount: lineDiscounts[index],
          })),
        },
        events: { create: { status: 'PENDING_PAYMENT' } },
      },
      select: summary,
    });

    await enqueueMail(tx, 'ORDER_CREATED', { id: order.id, email });
    await tx.cart.delete({ where: { id: cart.id } });
    return order;
  }

  private async consumePromocode(
    tx: Tx,
    promocode: { id: string; perCustomerLimit: number },
    email: string,
  ) {
    const total = await tx.$executeRaw`
      UPDATE promocodes SET used_count = used_count + 1
      WHERE id = ${promocode.id}::uuid AND used_count < total_limit
    `;
    if (total === 0) {
      throw conflict(
        'PROMOCODE_LIMIT_REACHED',
        'Promocode usage limit is reached',
      );
    }

    const own = await tx.$executeRaw`
      INSERT INTO promocode_usages AS u (promocode_id, email, used_count, max_uses)
      VALUES (${promocode.id}::uuid, ${email}, 1, ${promocode.perCustomerLimit})
      ON CONFLICT (promocode_id, email)
      DO UPDATE SET used_count = u.used_count + 1 WHERE u.used_count < u.max_uses
    `;
    if (own === 0) {
      throw conflict(
        'PROMOCODE_CUSTOMER_LIMIT_REACHED',
        'You have already used this promocode',
      );
    }
  }

  private async findByKey(key: string, email: string) {
    const found = await this.prisma.order.findUnique({
      where: { idempotencyKey: key },
      select: { ...summary, email: true },
    });
    if (!found) return null;
    const { email: owner, ...order } = found;
    if (owner !== email) {
      throw conflict(
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for another order',
      );
    }
    return order;
  }

  private outOfStock(variantId: string) {
    return conflict('OUT_OF_STOCK', 'Not enough items in stock', { variantId });
  }
}

const summary = {
  id: true,
  number: true,
  status: true,
  total: true,
  discount: true,
  deliveryCost: true,
  expiresAt: true,
  accessToken: true,
} satisfies Prisma.OrderSelect;
