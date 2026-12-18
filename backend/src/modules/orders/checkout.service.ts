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
import { consumePromocode } from '../promocodes/promocode-usage';
import { takeStock } from './order-state';
import type { Tx } from '../../infra/prisma/tx';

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

    const stock = await takeStock(tx, cart.items);
    if (!stock.taken) throw this.outOfStock(stock.variantId);
    const lines = cart.items.map((item) => {
      const price = stock.prices.get(item.variantId)!;
      if (price !== item.priceWhenAdded) {
        throw conflict('PRICE_CHANGED', 'The price has changed', {
          variantId: item.variantId,
          oldPrice: item.priceWhenAdded,
          newPrice: price,
        });
      }
      return {
        variantId: item.variantId,
        quantity: item.quantity,
        price,
        categoryId: item.variant.product.categoryId,
      };
    });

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
      const used = await consumePromocode(
        tx,
        promocode.id,
        user?.email ?? email,
      );
      if (used === 'total limit') {
        throw conflict(
          'PROMOCODE_LIMIT_REACHED',
          'Promocode usage limit is reached',
        );
      }
      if (used === 'customer limit') {
        throw conflict(
          'PROMOCODE_CUSTOMER_LIMIT_REACHED',
          'You have already used this promocode',
        );
      }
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
