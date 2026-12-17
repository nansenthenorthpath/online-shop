export class PromocodeCategoryNameResponse {
  id: string;
  name: string;
}

export class PromocodeCategoryResponse {
  category: PromocodeCategoryNameResponse;
}

export class PromocodeResponse {
  id: string;
  code: string;
  type: 'PERCENT' | 'FIXED';
  value: number;
  minOrderAmount: number;
  startsAt: Date;
  endsAt: Date;
  totalLimit: number;
  perCustomerLimit: number;
  usedCount: number;
  categories: PromocodeCategoryResponse[];
}
