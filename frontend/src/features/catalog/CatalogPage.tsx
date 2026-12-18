import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import { z } from 'zod';
import { api, query as queryString } from '../../shared/api';
import { money, moneyInput } from '../../shared/format';
import { optionalMoney } from '../../shared/form';
import type { Category, ProductPage } from '../../shared/types';
import { Button, Drawer, EmptyState, ErrorState, Icon, Pager, Skeleton, Switch, TextField, usePageTitle } from '../../ui';
import { ProductCard } from './ProductCard';

const schema = z.object({ minPrice: optionalMoney, maxPrice: optionalMoney });

const isAttribute = (key: string) => /^attributes\[.+\]$/.test(key);

type Facets = { keys: { name: string; values: { value: string; count: number }[] }[]; min?: number; max?: number };

function useFacets(params: URLSearchParams): Facets {
  const search = params.get('search') ?? '';
  const category = params.get('category') ?? '';
  const sample = useQuery({
    queryKey: ['facets', search, category],
    queryFn: () => api<ProductPage>(`/products${queryString({ search, category, limit: 100 })}`),
    staleTime: 60_000,
  });
  const selected = [...params].flatMap(([key, value]) => {
    const match = /^attributes\[(.+)\]$/.exec(key);
    return match ? [[match[1], value] as const] : [];
  });
  const counts = new Map<string, Map<string, number>>();
  let min: number | undefined;
  let max: number | undefined;
  for (const product of sample.data?.items ?? []) {
    const seen = new Set<string>();
    for (const variant of product.variants) {
      min = min === undefined ? variant.price : Math.min(min, variant.price);
      max = max === undefined ? variant.price : Math.max(max, variant.price);
      for (const [key, value] of Object.entries(variant.attributes)) {
        const values = counts.get(key) ?? new Map<string, number>();
        counts.set(key, values);
        if (!values.has(value)) values.set(value, 0);
        const fits = selected.every(([k, v]) => k === key || variant.attributes[k] === v);
        const id = `${key}\u0000${value}`;
        if (!fits || seen.has(id)) continue;
        seen.add(id);
        values.set(value, (values.get(value) ?? 0) + 1);
      }
    }
  }
  const collator = new Intl.Collator(undefined, { numeric: true });
  return {
    min,
    max,
    keys: [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, values]) => ({
        name,
        values: [...values].map(([value, count]) => ({ value, count })).sort((a, b) => collator.compare(a.value, b.value)),
      })),
  };
}

function Section({ title, children, open = true }: { title: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="filter-section" open={open}>
      <summary>{title}<Icon name="chevronDown" /></summary>
      <div className="filter-section-body">{children}</div>
    </details>
  );
}

function Filters({ facets }: { facets: Facets }) {
  const [params, setParams] = useSearchParams();
  const price = (key: string) => (params.get(key) ? moneyInput(Number(params.get(key))) : '');
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { minPrice: price('minPrice'), maxPrice: price('maxPrice') },
  });
  const { errors } = form.formState;
  const minParam = params.get('minPrice');
  const maxParam = params.get('maxPrice');
  useEffect(() => {
    form.reset({ minPrice: minParam ? moneyInput(Number(minParam)) : '', maxPrice: maxParam ? moneyInput(Number(maxParam)) : '' });
  }, [form, minParam, maxParam]);

  function change(edit: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(params);
    edit(next);
    next.delete('page');
    setParams(next);
  }

  const applyPrice = form.handleSubmit((values) =>
    change((next) => {
      if (values.minPrice !== null) next.set('minPrice', String(values.minPrice));
      else next.delete('minPrice');
      if (values.maxPrice !== null) next.set('maxPrice', String(values.maxPrice));
      else next.delete('maxPrice');
    }),
  );

  return (
    <div className="filter-list">
      <Section title="Price, UAH">
        <form noValidate onSubmit={(e) => { e.preventDefault(); void applyPrice(); }}>
          <div className="price-pair">
            <TextField label={<span className="visually-hidden">Price from</span>} placeholder={facets.min !== undefined ? `From ${Math.floor(facets.min / 100)}` : 'From'} inputMode="decimal" error={errors.minPrice} {...form.register('minPrice', { onBlur: () => void applyPrice() })} />
            <TextField label={<span className="visually-hidden">Price to</span>} placeholder={facets.max !== undefined ? `To ${Math.ceil(facets.max / 100)}` : 'To'} inputMode="decimal" error={errors.maxPrice} {...form.register('maxPrice', { onBlur: () => void applyPrice() })} />
          </div>
          <button type="submit" className="visually-hidden">Apply price</button>
        </form>
      </Section>

      <Section title="Availability">
        <Switch label="In stock only" checked={params.get('inStock') === 'true'} onChange={(e) => change((next) => (e.target.checked ? next.set('inStock', 'true') : next.delete('inStock')))} />
      </Section>

      {facets.keys.map((facet) => {
        const key = `attributes[${facet.name}]`;
        const current = params.get(key);
        return (
          <Section key={facet.name} title={facet.name.charAt(0).toUpperCase() + facet.name.slice(1)} open={facet.values.length <= 12 || !!current}>
            <div className="chip-row wrap" role="group" aria-label={facet.name}>
              {facet.values.map(({ value, count }) => (
                <button
                  key={value}
                  type="button"
                  className="chip"
                  aria-pressed={current === value}
                  disabled={count === 0 && current !== value}
                  onClick={() => change((next) => (current === value ? next.delete(key) : next.set(key, value)))}
                >
                  {value}<span className="chip-count">{count}</span>
                </button>
              ))}
            </div>
          </Section>
        );
      })}
    </div>
  );
}

function GridSkeleton() {
  return (
    <ul className="product-grid" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} className="card product-card">
          <Skeleton className="media" style={{ aspectRatio: '4 / 3', borderRadius: 0 }} />
          <div className="product-card-body"><Skeleton width="40%" height="0.8rem" /><Skeleton width="80%" height="1.1rem" /><Skeleton width="30%" height="1rem" /></div>
        </li>
      ))}
    </ul>
  );
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const [drawer, setDrawer] = useState(false);
  const search = params.toString();
  const categories = useQuery({ queryKey: ['categories'], queryFn: () => api<Category[]>('/categories') });
  const products = useQuery({
    queryKey: ['products', search],
    queryFn: () => api<ProductPage>(`/products?${search}`),
    placeholderData: (previous) => previous,
  });
  const facets = useFacets(params);
  const query = params.get('search');
  usePageTitle(query ? `Results for “${query}”` : 'Shop');

  const category = params.get('category') ?? '';
  const sort = params.get('sort') ?? 'newest';
  const attributeKeys = [...params.keys()].filter(isAttribute);
  const active = [
    ...(query ? [{ key: 'search', label: `“${query}”`, remove: ['search'] }] : []),
    ...(params.get('minPrice') || params.get('maxPrice')
      ? [{ key: 'price', label: `${params.get('minPrice') ? money(Number(params.get('minPrice'))) : '0'} – ${params.get('maxPrice') ? money(Number(params.get('maxPrice'))) : 'any'}`, remove: ['minPrice', 'maxPrice'] }]
      : []),
    ...(params.get('inStock') === 'true' ? [{ key: 'inStock', label: 'In stock', remove: ['inStock'] }] : []),
    ...attributeKeys.map((key) => ({ key, label: `${key.slice(11, -1)}: ${params.get(key)}`, remove: [key] })),
  ];
  const filterCount = active.filter((a) => a.key !== 'search').length;

  function update(change: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(params);
    change(next);
    next.delete('page');
    setParams(next);
  }

  return (
    <div className="stack-lg">
      <h1 className="visually-hidden">{query ? `Results for “${query}”` : 'Shop'}</h1>

      <div className="chip-row" role="group" aria-label="Categories">
        <button className="chip" aria-pressed={category === ''} onClick={() => update((next) => next.delete('category'))}>All</button>
        {categories.data?.map((c) => (
          <button key={c.id} className="chip" aria-pressed={category === c.name} onClick={() => update((next) => next.set('category', c.name))}>{c.name}</button>
        ))}
        {categories.isLoading && <Skeleton width="6rem" height="2.25rem" style={{ borderRadius: 999 }} />}
      </div>

      <div className="catalog-layout">
        <aside className="filters" aria-label="Filters">
          <div className="card card-pad filter-card">
            <Filters facets={facets} />
          </div>
        </aside>

        <div className="stack">
          <p className="muted num" role="status" aria-live="polite">
            {products.data ? `${products.data.total} product${products.data.total === 1 ? '' : 's'}` : '\u00a0'}
          </p>
          <div className="catalog-toolbar">
            <Button className="filters-trigger" icon="filter" onClick={() => setDrawer(true)}>
              Filters{filterCount > 0 && <span className="counter">{filterCount}</span>}
            </Button>
            <label className="cluster sort">
              <span className="muted small sort-label">Sort by</span>
              <select className="select select-sm" value={sort} onChange={(e) => update((next) => (e.target.value === 'newest' ? next.delete('sort') : next.set('sort', e.target.value)))}>
                <option value="newest">Newest</option>
                <option value="name">Name</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
              </select>
            </label>
          </div>

          {active.length > 0 && (
            <div className="chip-row wrap" aria-label="Active filters" role="group">
              {active.map((a) => (
                <button key={a.key} className="chip chip-active" aria-label={`Remove filter ${a.label}`} onClick={() => update((next) => a.remove.forEach((key) => next.delete(key)))}>
                  {a.label}<Icon name="x" />
                </button>
              ))}
              <Button size="sm" variant="plain" onClick={() => setParams({})}>Clear all</Button>
            </div>
          )}

          {products.isLoading && <GridSkeleton />}
          {products.error && !products.data && <ErrorState error={products.error} onRetry={() => void products.refetch()} />}
          {products.data?.items.length === 0 && (
            <div className="card">
              <EmptyState icon="search" title="No products found" actions={<Button variant="primary" onClick={() => setParams({})}>Clear filters</Button>}>
              </EmptyState>
            </div>
          )}
          {products.data && products.data.items.length > 0 && (
            <>
              <ul className="product-grid" aria-label="Products" style={{ opacity: products.isPlaceholderData ? 0.6 : 1, transition: 'opacity var(--dur-base)' }}>
                {products.data.items.map((product) => <ProductCard key={product.id} product={product} />)}
              </ul>
              <Pager {...products.data} onChange={(page) => {
                const next = new URLSearchParams(params);
                next.set('page', String(page));
                setParams(next);
                window.scrollTo({ top: 0 });
              }} />
            </>
          )}
        </div>
      </div>

      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        title="Filters"
        side="left"
        footer={<Button variant="primary" block onClick={() => setDrawer(false)}>{products.data ? `Show ${products.data.total} product${products.data.total === 1 ? '' : 's'}` : 'Show results'}</Button>}
      >
        <Filters facets={facets} />
      </Drawer>
    </div>
  );
}
