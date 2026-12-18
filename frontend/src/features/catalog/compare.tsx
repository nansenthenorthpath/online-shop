import { useQueries } from '@tanstack/react-query';
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../shared/api';
import { money } from '../../shared/format';
import type { Product } from '../../shared/types';
import { Badge, Button, Dialog, Switch, EmptyState, ErrorMessage, ProductImage, Skeleton, useToast } from '../../ui';

export const COMPARE_LIMIT = 4;
const STORAGE = 'compare';

type CompareState = { ids: string[]; has: (id: string) => boolean; toggle: (id: string) => void; remove: (id: string) => void; clear: () => void };

const Context = createContext<CompareState | null>(null);

function read(): string[] {
  try {
    const value = JSON.parse(sessionStorage.getItem(STORAGE) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string').slice(0, COMPARE_LIMIT) : [];
  } catch {
    return [];
  }
}

export function CompareProvider({ children }: { children: ReactNode }) {
  const [ids, setIds] = useState<string[]>(read);
  const toast = useToast();

  useEffect(() => sessionStorage.setItem(STORAGE, JSON.stringify(ids)), [ids]);

  const toggle = useCallback((id: string) => {
    if (!ids.includes(id) && ids.length >= COMPARE_LIMIT) {
      toast({ title: `You can compare up to ${COMPARE_LIMIT} products`, description: 'Remove one to add another.', tone: 'danger' });
      return;
    }
    setIds(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  }, [ids, toast]);

  const value = useMemo<CompareState>(() => ({
    ids,
    has: (id) => ids.includes(id),
    toggle,
    remove: (id) => setIds((list) => list.filter((x) => x !== id)),
    clear: () => setIds([]),
  }), [ids, toggle]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useCompare() {
  const value = useContext(Context);
  if (!value) throw new Error('CompareProvider is missing');
  return value;
}

function priceRange(product: Product) {
  const prices = product.variants.map((v) => v.price);
  if (prices.length === 0) return '—';
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return low === high ? money(low) : `${money(low)} – ${money(high)}`;
}

function CompareTable({ ids, onRemove }: { ids: string[]; onRemove: (id: string) => void }) {
  const [diffOnly, setDiffOnly] = useState(false);
  const results = useQueries({
    queries: ids.map((id) => ({ queryKey: ['product', id], queryFn: () => api<Product>(`/products/${id}`) })),
  });
  const products = results.flatMap((r) => (r.data ? [r.data] : []));
  const failed = results.find((r) => r.error);

  if (results.some((r) => r.isLoading)) return <div className="stack"><Skeleton height="9rem" /><Skeleton height="12rem" /></div>;
  if (products.length === 0) return failed ? <ErrorMessage error={failed.error} /> : null;

  const keys = [...new Set(products.flatMap((p) => p.variants.flatMap((v) => Object.keys(v.attributes))))].sort();
  const values = (product: Product, key: string) => [...new Set(product.variants.flatMap((v) => (v.attributes[key] ? [v.attributes[key]] : [])))];

  const stockOf = (p: Product) => p.variants.reduce((sum, v) => sum + v.stock, 0);
  type Row = { id: string; label: string; keys: string[]; cell: (p: Product) => ReactNode; className?: string };
  const rows: Row[] = [
    { id: 'category', label: 'Category', keys: products.map((p) => p.category.name), cell: (p) => p.category.name },
    { id: 'price', label: 'Price', keys: products.map(priceRange), cell: priceRange, className: 'price' },
    { id: 'stock', label: 'Availability', keys: products.map((p) => String(stockOf(p) > 0)), cell: (p) => (stockOf(p) > 0 ? <Badge tone="success">In stock</Badge> : <Badge tone="danger">Out of stock</Badge>) },
    { id: 'variants', label: 'Variants', keys: products.map((p) => String(p.variants.length)), cell: (p) => p.variants.length },
    ...keys.map((key) => ({ id: `attr-${key}`, label: key, keys: products.map((p) => values(p, key).join(', ')), cell: (p: Product) => values(p, key).join(', ') || '—' })),
    { id: 'details', label: 'Details', keys: products.map((p) => p.description), cell: (p) => p.description || '—', className: 'small muted' },
  ];
  const differs = (keys: string[]) => new Set(keys).size > 1;
  const visible = diffOnly ? rows.filter((row) => differs(row.keys)) : rows;

  return (
    <div className="stack">
      <Switch label="Show differences only" hint={`${rows.filter((r) => differs(r.keys)).length} of ${rows.length} rows differ`} checked={diffOnly} onChange={(e) => setDiffOnly(e.target.checked)} />
      <div className="table-wrap">
        <table className="table compare-table">
          <caption className="visually-hidden">Product comparison</caption>
          <thead>
            <tr>
              <th scope="col"><span className="visually-hidden">Feature</span></th>
              {products.map((p) => (
                <th key={p.id} scope="col">
                  <ProductImage src={p.photoUrl} name={p.name} />
                  <div className="cell-title compare-name">{p.name}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} data-diff={differs(row.keys) || undefined}>
                <th scope="row">{row.label}</th>
                {products.map((p) => <td key={p.id} className={row.className}>{row.cell(p)}</td>)}
              </tr>
            ))}
            {diffOnly && visible.length === 0 && <tr><td colSpan={products.length + 1} className="muted">These products have identical specifications.</td></tr>}
            <tr>
              <th scope="row"><span className="visually-hidden">Actions</span></th>
              {products.map((p) => (
                <td key={p.id}>
                  <div className="stack-sm">
                    <Link className="btn btn-tinted btn-sm" to={`/products/${p.id}`}>View product</Link>
                    <Button size="sm" variant="plain" onClick={() => onRemove(p.id)}>Remove</Button>
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function CompareTray() {
  const compare = useCompare();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (compare.ids.length === 0) setOpen(false);
  }, [compare.ids.length]);

  return (
    <>
      {compare.ids.length > 0 && (
        <div className="compare-tray" role="region" aria-label="Product comparison">
          <span className="strong num">{compare.ids.length} to compare</span>
          <Button size="sm" variant="primary" icon="compare" disabled={compare.ids.length < 2} onClick={() => setOpen(true)}>
            {compare.ids.length < 2 ? 'Add one more' : 'Compare'}
          </Button>
          <Button size="sm" variant="plain" onClick={compare.clear}>Clear</Button>
        </div>
      )}
      <Dialog open={open} onClose={() => setOpen(false)} title="Compare products" size="wide">
        {compare.ids.length === 0 ? <EmptyState icon="compare" title="Nothing to compare" /> : <CompareTable ids={compare.ids} onRemove={compare.remove} />}
      </Dialog>
    </>
  );
}
