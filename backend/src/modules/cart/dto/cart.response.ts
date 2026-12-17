export class CartPromocodeErrorResponse {
  code: string;
  message: string;
}

export class CartPromocodeResponse {
  code: string;
  valid: boolean;
  discount: number;
  error?: CartPromocodeErrorResponse;
}

export class CartItemResponse {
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
}

export class CartResponse {
  id: string;
  items: CartItemResponse[];
  subtotal: number;
  promocode: CartPromocodeResponse | null;
  discount: number;
  total: number;
}
