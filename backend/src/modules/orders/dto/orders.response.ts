type OrderStatusValue =
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'REFUNDED';

export class OrderAddressResponse {
  city: string;
  street: string;
}

export class OrderVariantProductResponse {
  name: string;
}

export class OrderVariantResponse {
  sku: string;
  product: OrderVariantProductResponse;
}

export class OrderItemResponse {
  id: string;
  price: number;
  quantity: number;
  discount: number;
  variant: OrderVariantResponse;
}

export class OrderEventResponse {
  status: OrderStatusValue;
  createdAt: Date;
}

export class OrderPaymentResponse {
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  amount: number;
  createdAt: Date;
}

export class OrderRefundResponse {
  id: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  amount: number;
  reason: string;
  createdAt: Date;
}

class OrderBaseResponse {
  id: string;
  number: number;
  status: OrderStatusValue;
  email: string;
  deliveryMethod: string;
  address: OrderAddressResponse;
  discount: number;
  deliveryCost: number;
  total: number;
  refundedAmount: number;
  expiresAt: Date;
  paidAt: Date | null;
  createdAt: Date;
  events: OrderEventResponse[];
  payments: OrderPaymentResponse[];
  refunds: OrderRefundResponse[];
}

export class OrderResponse extends OrderBaseResponse {
  items: OrderItemResponse[];
}

export class ManagerOrderItemResponse extends OrderItemResponse {
  refundedQuantity: number;
  restockedQuantity: number;
}

export class ManagerOrderResponse extends OrderBaseResponse {
  items: ManagerOrderItemResponse[];
}

export class OrderPageResponse {
  items: OrderResponse[];
  total: number;
  page: number;
  limit: number;
}

export class CheckoutResponse {
  id: string;
  number: number;
  status: OrderStatusValue;
  total: number;
  discount: number;
  deliveryCost: number;
  expiresAt: Date;
  accessToken: string;
}

export class DeliveryOptionResponse {
  method: 'COURIER' | 'POST' | 'PICKUP';
  cost: number;
}
