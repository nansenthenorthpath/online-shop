export type Role = 'CUSTOMER' | 'MANAGER' | 'ADMIN';
export type User = { id: string; email: string; role: Role };

export type Variant = {
  id: string;
  sku: string;
  price: number;
  oldPrice: number | null;
  stock: number;
  attributes: Record<string, string>;
};

export type Product = {
  id: string;
  name: string;
  description: string;
  photoUrl: string | null;
  category: { id: string; name: string };
  variants: Variant[];
};

export type Page<T> = { items: T[]; total: number; page: number; limit: number };
export type Category = { id: string; name: string };

export type Cart = {
  id: string;
  subtotal: number;
  discount: number;
  total: number;
  promocode: null | {
    code: string;
    valid: boolean;
    discount: number;
    error?: { code: string; message: string };
  };
  items: {
    variantId: string;
    name: string;
    sku: string;
    attributes: Record<string, string>;
    quantity: number;
    price: number;
    priceWhenAdded: number;
    priceChanged: boolean;
    available: number;
    inStock: boolean;
    lineTotal: number;
  }[];
};

export const ORDER_STATUSES = [
  'PENDING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED', 'SHIPPED', 'DELIVERED', 'REFUNDED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type Order = {
  id: string;
  number: number;
  status: OrderStatus;
  email: string;
  deliveryMethod: string;
  address: { city: string; street: string };
  discount: number;
  deliveryCost: number;
  total: number;
  refundedAmount: number;
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
  items: {
    id: string;
    price: number;
    quantity: number;
    discount: number;
    refundedQuantity?: number;
    restockedQuantity?: number;
    variant: { sku: string; product: { name: string } };
  }[];
  events: { status: OrderStatus; createdAt: string }[];
  payments: { status: string; amount: number; createdAt: string }[];
  refunds: { status: string; amount: number; reason: string; createdAt: string }[];
};

export type Address = { id: string; city: string; street: string };

export type Promocode = {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minOrderAmount: number;
  startsAt: string;
  endsAt: string;
  totalLimit: number;
  perCustomerLimit: number;
  usedCount: number;
  categories: { category: Category }[];
};
