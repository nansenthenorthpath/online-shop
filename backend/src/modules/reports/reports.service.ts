import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma/prisma.service';
import {
  PaymentLogQueryDto,
  PeriodDto,
  WebhookLogQueryDto,
} from './dto/reports.dto';

const DAY = 24 * 60 * 60 * 1000;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async sales(period: PeriodDto) {
    const { from, to } = this.range(period);
    return this.prisma.$queryRaw`
      WITH paid AS (
        SELECT (paid_at AT TIME ZONE 'UTC')::date AS day,
               count(*)::int AS orders,
               sum(total)::float8 AS revenue
        FROM orders
        WHERE paid_at >= ${from} AND paid_at < ${to}
        GROUP BY 1
      ), refunded AS (
        SELECT (r.created_at AT TIME ZONE 'UTC')::date AS day,
               sum(r.amount)::float8 AS refunds
        FROM refunds r
        WHERE r.status <> 'FAILED' AND r.payment_id IS NULL
          AND r.created_at >= ${from} AND r.created_at < ${to}
        GROUP BY 1
      )
      SELECT to_char(day, 'YYYY-MM-DD') AS day,
             coalesce(orders, 0) AS "paidOrders",
             coalesce(revenue, 0) AS revenue,
             coalesce(refunds, 0) AS refunds,
             coalesce(revenue, 0) - coalesce(refunds, 0) AS "netRevenue",
             coalesce(round((revenue / nullif(orders, 0))::numeric), 0)::float8 AS "averageOrder"
      FROM paid FULL JOIN refunded USING (day)
      ORDER BY day
    `;
  }

  async conversion(period: PeriodDto) {
    const { from, to } = this.range(period);
    const [row] = await this.prisma.$queryRaw<unknown[]>`
      SELECT count(*)::int AS placed,
             count(paid_at)::int AS paid,
             count(*) FILTER (WHERE status = 'EXPIRED')::int AS expired,
             count(*) FILTER (WHERE status = 'CANCELLED')::int AS cancelled,
             coalesce(round(count(paid_at)::numeric / nullif(count(*), 0), 4), 0)::float8 AS "paidShare"
      FROM orders
      WHERE created_at >= ${from} AND created_at < ${to}
    `;
    return row;
  }

  async topProducts(period: PeriodDto) {
    const { from, to } = this.range(period);
    return this.prisma.$queryRaw`
      WITH lines AS (
        SELECT i.id, i.order_id, i.variant_id, i.quantity,
               (i.price * i.quantity - i.discount)::numeric AS revenue
        FROM order_items i
        JOIN orders o ON o.id = i.order_id
        WHERE o.paid_at >= ${from} AND o.paid_at < ${to} AND o.status <> 'CANCELLED'
      ), returned AS (
        SELECT ri.order_item_id, sum(ri.quantity) AS quantity
        FROM refund_items ri
        JOIN refunds r ON r.id = ri.refund_id AND r.status <> 'FAILED'
        GROUP BY ri.order_item_id
      ), by_amount AS (
        SELECT o.id AS order_id,
               least(1, coalesce(sum(r.amount) FILTER (WHERE NOT f.has_items), 0)::numeric
                 / nullif(o.total - coalesce(sum(r.amount) FILTER (WHERE f.has_items), 0), 0)) AS share
        FROM refunds r
        JOIN orders o ON o.id = r.order_id
        CROSS JOIN LATERAL (
          SELECT EXISTS (SELECT 1 FROM refund_items x WHERE x.refund_id = r.id) AS has_items
        ) f
        WHERE r.status <> 'FAILED' AND r.payment_id IS NULL
          AND o.paid_at >= ${from} AND o.paid_at < ${to} AND o.status <> 'CANCELLED'
        GROUP BY o.id, o.total
      )
      SELECT p.id, p.name,
             sum(CASE WHEN coalesce(a.share, 0) >= 1 THEN 0
                      ELSE l.quantity - coalesce(x.quantity, 0) END)::int AS quantity,
             round(sum(l.revenue * (l.quantity - coalesce(x.quantity, 0)) / l.quantity
                       * (1 - coalesce(a.share, 0))))::float8 AS revenue
      FROM lines l
      LEFT JOIN returned x ON x.order_item_id = l.id
      LEFT JOIN by_amount a ON a.order_id = l.order_id
      JOIN variants v ON v.id = l.variant_id
      JOIN products p ON p.id = v.product_id
      GROUP BY p.id, p.name
      ORDER BY revenue DESC, p.id
      LIMIT 20
    `;
  }

  async promocodes(period: PeriodDto) {
    const { from, to } = this.range(period);
    return this.prisma.$queryRaw`
      SELECT c.code,
             count(o.id)::int AS uses,
             coalesce(sum(o.discount), 0)::float8 AS discounts,
             coalesce(sum(o.total - o.refunded_amount), 0)::float8 AS revenue
      FROM promocodes c
      LEFT JOIN orders o ON o.promocode_id = c.id
        AND o.paid_at >= ${from} AND o.paid_at < ${to}
        AND o.status <> 'CANCELLED'
      GROUP BY c.id, c.code
      ORDER BY uses DESC, c.code
    `;
  }

  paymentRequests(query: PaymentLogQueryDto) {
    return this.prisma.paymentRequestLog.findMany({
      where: { type: query.type },
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
  }

  webhooks(query: WebhookLogQueryDto) {
    return this.prisma.webhookEvent.findMany({
      where: { type: query.type, result: query.result },
      orderBy: { receivedAt: 'desc' },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    });
  }

  private range(period: PeriodDto) {
    const to = period.to ? new Date(period.to) : new Date();
    const from = period.from
      ? new Date(period.from)
      : new Date(to.getTime() - 30 * DAY);
    if (!(from < to)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'from must be before to',
      });
    }
    return { from, to };
  }
}
