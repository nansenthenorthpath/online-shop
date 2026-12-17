import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api } from '../../shared/api';
import { money, moneyInput, parseMoney } from '../../shared/format';
import { ErrorMessage, Pager } from '../../shared/ui';
import type { Category, Page, Product } from '../../shared/types';

function Filters() {
  const [params, setParams] = useSearchParams();
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const price = (key: string) => (params.get(key) ? moneyInput(Number(params.get(key))) : '');
  const [form, setForm] = useState({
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
  });
  const [error, setError] = useState<unknown>(null);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });

  function apply(event: React.FormEvent) {
    event.preventDefault();
    try {
      const next = new URLSearchParams();
      if (form.search) next.set('search', form.search);
      if (form.category) next.set('category', form.category);
      if (form.minPrice) next.set('minPrice', String(parseMoney(form.minPrice)));
      if (form.maxPrice) next.set('maxPrice', String(parseMoney(form.maxPrice)));
      if (form.inStock) next.set('inStock', 'true');
      if (form.sort !== 'newest') next.set('sort', form.sort);
      for (const pair of form.attributes.split(',')) {
        const [key, value] = pair.split('=').map((part) => part.trim());
        if (key && value) next.set(`attributes[${key}]`, value);
      }
      setError(null);
      setParams(next);
    } catch (e) {
      setError(e);
    }
  }

  return (
    <form className="form" onSubmit={apply}>
      <label>Search<input value={form.search} onChange={(e) => set({ search: e.target.value })} /></label>
      <label>Category
        <select value={form.category} onChange={(e) => set({ category: e.target.value })}>
          <option value="">All</option>
          {categories.data?.map((c) => <option key={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label>Price from, UAH<input value={form.minPrice} onChange={(e) => set({ minPrice: e.target.value })} /></label>
      <label>Price to, UAH<input value={form.maxPrice} onChange={(e) => set({ maxPrice: e.target.value })} /></label>
      <label>Attributes<input placeholder="color=red, size=M" value={form.attributes} onChange={(e) => set({ attributes: e.target.value })} /></label>
      <label>Sort
        <select value={form.sort} onChange={(e) => set({ sort: e.target.value })}>
          <option value="newest">Newest</option>
          <option value="name">Name</option>
          <option value="price_asc">Price: low to high</option>
          <option value="price_desc">Price: high to low</option>
        </select>
      </label>
      <div className="row">
        <input id="inStock" type="checkbox" checked={form.inStock} onChange={(e) => set({ inStock: e.target.checked })} />
        <span>In stock only</span>
      </div>
      <div className="row">
        <button>Apply filters</button>
        <button type="button" onClick={() => { setParams({}); setForm({ search: '', category: '', minPrice: '', maxPrice: '', attributes: '', inStock: false, sort: 'newest' }); }}>Reset</button>
      </div>
      <ErrorMessage error={error} />
    </form>
  );
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const products = useQuery({
    queryKey: ['products', search],
    queryFn: () => api<Page<Product>>(`/products?${search}`),
  });

  return (
    <div className="column">
      <h1>Catalog</h1>
      <Filters />
      <ErrorMessage error={products.error} />
      {products.isLoading && <p>Loading...</p>}
      {products.data?.items.length === 0 && <p>No products found.</p>}
      {products.data && products.data.items.length > 0 && (
        <>
          <table>
            <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Availability</th></tr></thead>
            <tbody>
              {products.data.items.map((product) => {
                const prices = product.variants.map((v) => v.price);
                return (
                  <tr key={product.id}>
                    <td><Link to={`/products/${product.id}`}>{product.name}</Link></td>
                    <td>{product.category.name}</td>
                    <td>from {money(Math.min(...prices))}</td>
                    <td>{product.variants.some((v) => v.stock > 0) ? 'In stock' : 'Out of stock'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pager {...products.data} onChange={(page) => {
            const next = new URLSearchParams(params);
            next.set('page', String(page));
            setParams(next);
          }} />
        </>
      )}
    </div>
  );
}
