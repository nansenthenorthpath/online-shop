import type { components } from './api.gen';

type Schemas = components['schemas'];

export type User = Schemas['UserResponse'];
export type Role = User['role'];
export type AccessToken = Schemas['AccessTokenResponse'];

export type Variant = Schemas['VariantResponse'];
export type Product = Schemas['ProductResponse'];
export type ProductPage = Schemas['ProductPageResponse'];
export type Category = Schemas['CategoryResponse'];

export type Cart = Schemas['CartResponse'];

export type Order = Schemas['OrderResponse'];
export type ManagerOrder = Schemas['ManagerOrderResponse'];
export type OrderPage = Schemas['OrderPageResponse'];
export type OrderStatus = Order['status'];
export type Checkout = Schemas['CheckoutResponse'];
export type DeliveryOption = Schemas['DeliveryOptionResponse'];
export type Payment = Schemas['PaymentResponse'];
export type RefundQuote = Schemas['RefundQuoteResponse'];

export type Address = Schemas['AddressResponse'];
export type Promocode = Schemas['PromocodeResponse'];

export type SalesDay = Schemas['SalesDayResponse'];
export type Conversion = Schemas['ConversionResponse'];
export type TopProduct = Schemas['TopProductResponse'];
export type PromocodeStats = Schemas['PromocodeStatsResponse'];
export type PaymentLog = Schemas['PaymentLogResponse'];
export type WebhookLog = Schemas['WebhookLogResponse'];

export const ORDER_STATUSES = [
  'PENDING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED', 'SHIPPED', 'DELIVERED', 'REFUNDED',
] as const satisfies readonly OrderStatus[];
