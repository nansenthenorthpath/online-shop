export class CategoryResponse {
  id: string;
  name: string;
}

export class VariantResponse {
  id: string;
  sku: string;
  price: number;
  oldPrice: number | null;
  stock: number;
  attributes: Record<string, string>;
}

export class ProductResponse {
  id: string;
  name: string;
  description: string;
  photoUrl: string | null;
  category: CategoryResponse;
  variants: VariantResponse[];
}

export class ProductPageResponse {
  items: ProductResponse[];
  total: number;
  page: number;
  limit: number;
}
