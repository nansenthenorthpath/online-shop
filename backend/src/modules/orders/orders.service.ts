import { Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { enqueueMail } from '../../infra/outbox/outbox';
import { PrismaService } from '../../infra/prisma/prisma.service';
import type { AuthUser } from '../../shared/auth/auth.types';
import { ManagerOrdersQueryDto, PageQueryDto } from './dto/orders-query.dto';
import { cancelOrder, invalidTransition } from './order-state';

const details = {
  id: true,
  number: true,
  status: true,
  email: true,
  deliveryMethod: true,
  address: true,
  discount: true,
  deliveryCost: true,
  total: true,
  refundedAmount: true,
  expiresAt: true,
  paidAt: true,
  createdAt: true,
  items: {
    select: {
      id: true,
      price: true,
      quantity: true,
      discount: true,
      variant: {
        select: { sku: true, product: { select: { name: true } } },
      },
    },
  },
  events: {
    select: { status: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
  payments: {
    select: { status: true, amount: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
  refunds: {
    select: { status: true, amount: true, reason: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.OrderSelect;

const withRefundedUnits = {
  ...details,
  items: {
    select: {
      ...details.items.select,
      refundItems: {
        select: {
          quantity: true,
          restock: true,
          refund: { select: { status: true } },
        },
      },
    },
  },
} satisfies Prisma.OrderSelect;

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async findForBuyer(id: string, token?: string, user?: AuthUser) {
    const order = await this.prisma.order.findFirst({
      where: { id, OR: this.buyer(token, user) },
      select: details,
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  async cancelForBuyer(id: string, token?: string, user?: AuthUser) {
    await this.findForBuyer(id, token, user);
    return this.cancel(id);
  }

  async cancel(id: string) {
    await this.prisma.$transaction((tx) =>
      cancelOrder(tx, id, ['PENDING_PAYMENT', 'PAID']),
    );
    return this.findOne(id);
  }

  listOwn(userId: string, query: PageQueryDto) {
    return this.list({ userId }, query);
  }

  listAll(query: ManagerOrdersQueryDto) {
    return this.list(
      {
        status: query.status,
        email: query.email?.toLowerCase(),
        ...(query.promocode && {
          promocode: { code: query.promocode.toUpperCase() },
        }),
        createdAt: {
          gte: query.from ? new Date(query.from) : undefined,
          lte: query.to ? new Date(query.to) : undefined,
        },
        total: { gte: query.minTotal, lte: query.maxTotal },
      },
      query,
    );
  }

  async findOne(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      select: withRefundedUnits,
    });
    if (!order) throw new NotFoundException('Order not found');

    return {
      ...order,
      items: order.items.map(({ refundItems, ...item }) => ({
        ...item,
        refundedQuantity: refundItems
          .filter((r) => r.refund.status !== 'FAILED')
          .reduce((sum, r) => sum + r.quantity, 0),
        restockedQuantity: refundItems
          .filter((r) => r.restock)
          .reduce((sum, r) => sum + r.quantity, 0),
      })),
    };
  }

  async changeStatus(id: string, to: 'SHIPPED' | 'DELIVERED') {
    const from: OrderStatus = to === 'SHIPPED' ? 'PAID' : 'SHIPPED';

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.order.updateMany({
        where: { id, status: from },
        data: { status: to },
      });
      if (count === 0) throw invalidTransition(to);

      await tx.orderEvent.create({ data: { orderId: id, status: to } });
      if (to === 'SHIPPED') {
        const order = await tx.order.findUniqueOrThrow({ where: { id } });
        await enqueueMail(tx, 'ORDER_SHIPPED', order);
      }
    });

    return this.findOne(id);
  }

  private buyer(token?: string, user?: AuthUser): Prisma.OrderWhereInput[] {
    const ways: Prisma.OrderWhereInput[] = [];
    if (typeof token === 'string' && token) ways.push({ accessToken: token });
    if (user) ways.push({ userId: user.id });
    return ways;
  }

  private async list(where: Prisma.OrderWhereInput, query: PageQueryDto) {
    const [total, items] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.findMany({
        where,
        select: details,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);
    return { items, total, page: query.page, limit: query.limit };
  }
}
