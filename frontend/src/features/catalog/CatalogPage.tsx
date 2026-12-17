import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FieldError, optionalMoney, parseAttributes } from '../../shared/form';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../shared/api';
import { money, moneyInput } from '../../shared/format';
import { ErrorMessage, Pager } from '../../shared/ui';
import type { Category, ProductPage } from '../../shared/types';

const schema = z.object({
  search: z.string(),
  category: z.string(),
  minPrice: optionalMoney,
  maxPrice: optionalMoney,
  attributes: z.string(),
  inStock: z.boolean(),
  sort: z.string(),
});

const empty = { search: '', category: '', minPrice: '', maxPrice: '', attributes: '', inStock: false, sort: 'newest' };

function Filters() {
  const [params, setParams] = useSearchParams();
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const price = (key: string) => (params.get(key) ? moneyInput(Number(params.get(key))) : '');
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      search: params.get('search') ?? '',
      category: params.get('category') ?? '',
      minPrice: price('minPrice'),
      maxPrice: price('maxPrice'),
      attributes: [...params]
        .flatMap(([key, value]) => {
          const match = /^attributes\[(.+)\]$/.exec(key);
          return match ? [`${match[1]}=${value}`] : [];
        })
        .join(', '),
      inStock: params.get('inStock') === 'true',
      sort: params.get('sort') ?? 'newest',
    },
  });
  const { errors } = form.formState;

  function apply(values: z.output<typeof schema>) {
    const next = new URLSearchParams();
    if (values.search) next.set('search', values.search);
    if (values.category) next.set('category', values.category);
    if (values.minPrice !== null) next.set('minPrice', String(values.minPrice));
    if (values.maxPrice !== null) next.set('maxPrice', String(values.maxPrice));
    if (values.inStock) next.set('inStock', 'true');
    if (values.sort !== 'newest') next.set('sort', values.sort);
    for (const [key, value] of Object.entries(parseAttributes(values.attributes))) {
      next.set(`attributes[${key}]`, value);
    }
    setParams(next);
  }

  return (
    <form className="form" noValidate onSubmit={form.handleSubmit(apply)}>
      <label>Search<input {...form.register('search')} /></label>
      <label>Category
        <select key={categories.data ? 'loaded' : 'loading'} {...form.register('category')}>
          <option value="">All</option>
          {categories.data?.map((c) => <option key={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Price from, UAH<input {...form.register('minPrice')} /><FieldError error={errors.minPrice} /></label>
      <label>Price to, UAH<input {...form.register('maxPrice')} /><FieldError error={errors.maxPrice} /></label>
      <label>Attributes<input placeholder="color=red, size=M" {...form.register('attributes')} /></label>
      <label>Sort
        <select {...form.register('sort')}>
          <option value="newest">Newest</option>
          <option value="name">Name</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </label>
      <div className="row">
        <input id="inStock" type="checkbox" {...form.register('inStock')} />
        <span>In stock only</span>
      </div>
      <div className="row">
        <button className="prominent">Apply filters</button>
        <button type="button" onClick={() => { setParams({}); form.reset(empty); }}>Reset</button>
      </div>
    </form>
  );
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const products = useQuery({
    queryKey: ['products', search],
    queryFn: () => api<ProductPage>(`/products?${search}`),
  });

  return (
    <div className="column">
      <h1>Catalog</h1>
      <div className="catalog">
      <Filters />
      <div className="column">
      <ErrorMessage error={products.error} />
      {products.isLoading && <p>Loading...</p>}
      {products.data?.items.length === 0 && <p>No products found.</p>}
      {products.data && products.data.items.length > 0 && (
        <>
          <ul className="products">
            {products.data.items.map((product) => (
              <li key={product.id}>
                <Link to={`/products/${product.id}`}>
                  <small>{product.category.name}</small>
                  <b>{product.name}</b>
                  <span>from {money(Math.min(...product.variants.map((v) => v.price)))}</span>
                  <small>{product.variants.some((v) => v.stock > 0) ? 'In stock' : 'Out of stock'}</small>
                </Link>
              </li>
            ))}
          </ul>
          <Pager {...products.data} onChange={(page) => {
            const next = new URLSearchParams(params);
            next.set('page', String(page));
            setParams(next);
          }} />
        </>
      )}
      </div>
      </div>
    </div>
  );
}
