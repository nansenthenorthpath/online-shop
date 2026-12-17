import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service';
import type { AuthUser } from '../../shared/auth/auth.types';
import { PromocodesService } from '../promocodes/promocodes.service';
import { AddItemDto } from './dto/cart.dto';
import { mergeCarts } from './merge-carts';

@Injectable()
export class CartService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly promocodes: PromocodesService,
  ) {}

  async applyPromocode(id: string, code: string, user?: AuthUser) {
    await this.assertAccess(id, user);
    const items = await this.prisma.cartItem.findMany({
      where: { cartId: id },
      include: { variant: { include: { product: true } } },
    });
    const promocodeId = await this.promocodes.findApplicable(
      code,
      items.map((item) => ({
        categoryId: item.variant.product.categoryId,
        lineTotal: item.variant.price * item.quantity,
      })),
    );

    await this.prisma.cart.update({ where: { id }, data: { promocodeId } });
    return this.view(id);
  }

  async removePromocode(id: string, user?: AuthUser) {
    await this.assertAccess(id, user);
    await this.prisma.cart.update({
      where: { id },
      data: { promocodeId: null },
    });
    return this.view(id);
  }

  async create(user?: AuthUser) {
    const cart = user
      ? await this.prisma.cart.upsert({
          where: { userId: user.id },
          create: { userId: user.id },
          update: {},
        })
      : await this.prisma.cart.create({ data: {} });

    return this.view(cart.id);
  }

  async get(id: string, user?: AuthUser) {
    await this.assertAccess(id, user);
    return this.view(id);
  }

  async addItem(id: string, dto: AddItemDto, user?: AuthUser) {
    await this.assertAccess(id, user);
    const variant = await this.findVariant(dto.variantId);

    await this.prisma.$transaction(async (tx) => {
      const item = await tx.cartItem.upsert({
        where: {
          cartId_variantId: { cartId: id, variantId: dto.variantId },
        },
        create: {
          cartId: id,
          variantId: dto.variantId,
          quantity: dto.quantity,
          priceWhenAdded: variant.price,
        },
        update: { quantity: { increment: dto.quantity } },
      });
      this.assertStock(item.quantity, variant.stock);
    });

    return this.view(id);
  }

  async setQuantity(
    id: string,
    variantId: string,
    quantity: number,
    user?: AuthUser,
  ) {
    await this.assertAccess(id, user);
    const variant = await this.findVariant(variantId);
    this.assertStock(quantity, variant.stock);

    const { count } = await this.prisma.cartItem.updateMany({
      where: { cartId: id, variantId },
      data: { quantity },
    });
    if (count === 0) throw new NotFoundException('Item is not in the cart');

    return this.view(id);
  }

  async removeItem(id: string, variantId: string, user?: AuthUser) {
    await this.assertAccess(id, user);
    await this.prisma.cartItem.deleteMany({ where: { cartId: id, variantId } });
    return this.view(id);
  }

  async acceptPrices(id: string, user?: AuthUser) {
    await this.assertAccess(id, user);
    await this.prisma.$executeRaw`
      UPDATE cart_items ci
      SET price_when_added = v.price
      FROM variants v
      WHERE v.id = ci.variant_id AND ci.cart_id = ${id}::uuid
    `;
    return this.view(id);
  }

  async mergeGuestCart(guestCartId: string, userId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM carts WHERE id = ${guestCartId}::uuid FOR UPDATE`;

      const guest = await tx.cart.findFirst({
        where: { id: guestCartId, userId: null },
        include: { items: true },
      });
      if (!guest) return;

      const own = await tx.cart.upsert({
        where: { userId },
        create: { userId },
        update: {},
        include: { items: true },
      });

      const all = [...guest.items, ...own.items];
      const variants = await tx.variant.findMany({
        where: { id: { in: all.map((item) => item.variantId) } },
        select: { id: true, stock: true },
      });
      const merged = mergeCarts(
        guest.items,
        own.items,
        Object.fromEntries(variants.map((v) => [v.id, v.stock])),
      );
      const priceWhenAdded = new Map(
        all.map((item) => [item.variantId, item.priceWhenAdded]),
      );

      await tx.cartItem.deleteMany({ where: { cartId: own.id } });
      await tx.cartItem.createMany({
        data: merged.map((line) => ({
          ...line,
          cartId: own.id,
          priceWhenAdded: priceWhenAdded.get(line.variantId) ?? 0,
        })),
      });
      if (!own.promocodeId && guest.promocodeId) {
        await tx.cart.update({
          where: { id: own.id },
          data: { promocodeId: guest.promocodeId },
        });
      }
      await tx.cart.delete({ where: { id: guest.id } });
    });
  }

  private async view(id: string) {
    const cart = await this.prisma.cart.findUniqueOrThrow({
      where: { id },
      include: {
        items: {
          orderBy: { id: 'asc' },
          include: {
            variant: { include: { product: true } },
          },
        },
      },
    });

    const items = cart.items.map(({ variant, ...item }) => ({
      variantId: variant.id,
      name: variant.product.name,
      sku: variant.sku,
      attributes: variant.attributes,
      quantity: item.quantity,
      price: variant.price,
      priceWhenAdded: item.priceWhenAdded,
      priceChanged: variant.price !== item.priceWhenAdded,
      available: variant.stock,
      inStock: variant.stock >= item.quantity,
      lineTotal: variant.price * item.quantity,
    }));
    const subtotal = items.reduce((sum, item) => sum + item.lineTotal, 0);

    const promocode = cart.promocodeId
      ? await this.promocodes.preview(
          cart.promocodeId,
          cart.items.map((item) => ({
            categoryId: item.variant.product.categoryId,
            lineTotal: item.variant.price * item.quantity,
          })),
        )
      : null;
    const discount = promocode?.discount ?? 0;

    return {
      id: cart.id,
      items,
      subtotal,
      promocode,
      discount,
      total: subtotal - discount,
    };
  }

  private async assertAccess(id: string, user?: AuthUser) {
    const cart = await this.prisma.cart.findUnique({
      where: { id },
      select: { userId: true },
    });
    if (!cart) throw new NotFoundException('Cart not found');
    if (cart.userId && cart.userId !== user?.id) throw new ForbiddenException();
  }

  private async findVariant(id: string) {
    const variant = await this.prisma.variant.findUnique({ where: { id } });
    if (!variant) throw new NotFoundException('Variant not found');
    return variant;
  }

  private assertStock(quantity: number, stock: number) {
    if (quantity > stock) {
      throw new ConflictException({
        code: 'OUT_OF_STOCK',
        message: 'Not enough items in stock',
        details: { available: stock },
      });
    }
  }
}
