export class SalesDayResponse {
  day: string;
  paidOrders: number;
  revenue: number;
  refunds: number;
  netRevenue: number;
  averageOrder: number;
}

export class ConversionResponse {
  placed: number;
  paid: number;
  expired: number;
  cancelled: number;
  paidShare: number;
}

export class TopProductResponse {
  id: string;
  name: string;
  quantity: number;
  revenue: number;
}

export class PromocodeStatsResponse {
  code: string;
  uses: number;
  discounts: number;
  revenue: number;
}

export class PaymentLogResponse {
  id: string;
  type: string;
  body: unknown;
  result: string;
  createdAt: Date;
}

export class WebhookLogResponse {
  id: string;
  eventId: string | null;
  type: string;
  body: string;
  result: string;
  receivedAt: Date;
}
