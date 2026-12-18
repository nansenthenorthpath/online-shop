export type Role = 'CUSTOMER' | 'MANAGER' | 'ADMIN';
export type Status = 'PENDING_PAYMENT' | 'PAID' | 'EXPIRED' | 'CANCELLED' | 'SHIPPED' | 'DELIVERED' | 'REFUNDED';

export interface DUser { id: string; email: string; password: string; role: Role }
export interface DCategory { id: string; name: string }
export interface DVariant { id: string; productId: string; sku: string; price: number; oldPrice: number | null; stock: number; attributes: Record<string, string> }
export interface DProduct { id: string; name: string; description: string; photoUrl: string | null; categoryId: string; createdAt: string }
export interface DCartItem { variantId: string; quantity: number; priceWhenAdded: number }
export interface DCart { id: string; userId: string | null; items: DCartItem[]; promocode: string | null }
export interface DPromocode { id: string; code: string; type: 'PERCENT' | 'FIXED'; value: number; minOrderAmount: number; startsAt: string; endsAt: string; totalLimit: number; perCustomerLimit: number; usedCount: number; categoryIds: string[] }
export interface DOrderItem { id: string; variantId: string; sku: string; name: string; price: number; quantity: number; discount: number; refundedQuantity: number; restockedQuantity: number }
export interface DPayment { id: string; status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; amount: number; createdAt: string }
export interface DRefund { id: string; status: 'PENDING' | 'SUCCEEDED' | 'FAILED'; amount: number; reason: string; createdAt: string }
export interface DOrder {
  id: string; number: number; userId: string | null; email: string; status: Status; deliveryMethod: string;
  address: { city: string; street: string }; discount: number; deliveryCost: number; total: number; refundedAmount: number;
  expiresAt: string; paidAt: string | null; createdAt: string; accessToken: string; promocode: string | null;
  items: DOrderItem[]; events: { status: Status; createdAt: string }[]; payments: DPayment[]; refunds: DRefund[];
}
export interface DAddress { id: string; userId: string; city: string; street: string }
export interface DLog { id: string; kind: 'payment-log' | 'webhook-log'; type: string; result: string; body: unknown; at: string; eventId: string | null }

export interface DB {
  seq: number; orderSeq: number;
  users: DUser[]; categories: DCategory[]; products: DProduct[]; variants: DVariant[];
  carts: DCart[]; promocodes: DPromocode[]; orders: DOrder[]; addresses: DAddress[]; logs: DLog[];
}
