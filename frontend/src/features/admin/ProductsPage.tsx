import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, ApiError, query } from '../../shared/api';
import { moneyInput, parseMoney } from '../../shared/format';
import { ErrorMessage, Pager } from '../../shared/ui';
import type { Product, ProductPage, Variant } from '../../shared/types';

type VariantForm = { sku: string; price: string; oldPrice: string; stock: string; attributes: string };

const emptyVariant: VariantForm = { sku: '', price: '', oldPrice: '', stock: '0', attributes: '' };

function toForm(v: Variant): VariantForm {
  return {
    sku: v.sku,
    price: moneyInput(v.price),
    oldPrice: moneyInput(v.oldPrice),
    stock: String(v.stock),
    attributes: Object.entries(v.attributes).map(([k, x]) => `${k}=${x}`).join(', '),
  };
}

function toBody(form: VariantForm) {
  const attributes: Record<string, string> = {};
  for (const pair of form.attributes.split(',')) {
    const [key, value] = pair.split('=').map((part) => part.trim());
    if (key && value) attributes[key] = value;
  }
  return {
    sku: form.sku,
    price: parseMoney(form.price),
    oldPrice: form.oldPrice ? parseMoney(form.oldPrice) : null,
    stock: Number(form.stock),
    attributes,
  };
}

function changes(base: Variant, form: VariantForm) {
  const before = toBody(toForm(base));
  const after = toBody(form);
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof typeof after)[]) {
    if (JSON.stringify(after[key]) !== JSON.stringify(before[key])) patch[key] = after[key];
  }
  if ('stock' in patch) patch.expectedStock = base.stock;
  return patch;
}

function VariantFields({ value, onChange }: { value: VariantForm; onChange: (v: VariantForm) => void }) {
  const set = (patch: Partial<VariantForm>) => onChange({ ...value, ...patch });
  return (
    <div className="row">
      <label>SKU<input required value={value.sku} onChange={(e) => set({ sku: e.target.value })} /></label>
      <label>Price, UAH<input required value={value.price} onChange={(e) => set({ price: e.target.value })} /></label>
      <label>Old price, UAH<input value={value.oldPrice} onChange={(e) => set({ oldPrice: e.target.value })} /></label>
      <label>Stock<input required type="number" min={0} value={value.stock} onChange={(e) => set({ stock: e.target.value })} /></label>
      <label>Attributes<input placeholder="color=red, size=M" value={value.attributes} onChange={(e) => set({ attributes: e.target.value })} /></label>
    </div>
  );
}

function VariantEditor({ productId, variant, onDone }: { productId: string; variant?: Variant; onDone: () => void }) {
  const [form, setForm] = useState(variant ? toForm(variant) : emptyVariant);
  const save = useMutation({
    mutationFn: () => api(variant ? `/admin/variants/${variant.id}` : `/admin/products/${productId}/variants`, {
      method: variant ? 'PATCH' : 'POST',
      body: variant ? changes(variant, form) : toBody(form),
    }),
    onSuccess: () => { if (!variant) setForm(emptyVariant); onDone(); },
  });
  const remove = useMutation({
    mutationFn: () => api(`/admin/variants/${variant!.id}`, { method: 'DELETE' }),
    onSuccess: onDone,
  });
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <VariantFields value={form} onChange={setForm} />
      <div className="row">
        <button disabled={save.isPending}>{variant ? 'Save variant' : 'Add variant'}</button>
        {variant && <button className="destructive" type="button" disabled={remove.isPending} onClick={() => { if (confirm(`Delete variant ${variant.sku}?`)) remove.mutate(); }}>Delete variant</button>}
        {save.isSuccess && <span>Saved</span>}
      </div>
      <ErrorMessage error={save.error ?? remove.error} />
      {save.error instanceof ApiError && save.error.code === 'STOCK_CHANGED' && (
        <div><button type="button" onClick={onDone}>Load the current stock</button></div>
      )}
    </form>
  );
}

function ProductEditor({ product, onDone }: { product: Product; onDone: () => void }) {
  const [form, setForm] = useState({
    name: product.name,
    description: product.description,
    category: product.category.name,
    photoUrl: product.photoUrl ?? '',
  });
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const save = useMutation({
    mutationFn: () => api(`/admin/products/${product.id}`, {
      method: 'PATCH',
      body: { ...form, photoUrl: form.photoUrl || null },
    }),
    onSuccess: onDone,
  });
  return (
    <details>
      <summary>{product.name} ({product.category.name}, variants: {product.variants.length})</summary>
      <div className="column">
        <form className="form" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <label>Name<input required value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label>Description<textarea value={form.description} onChange={(e) => set({ description: e.target.value })} /></label>
          <label>Category<input required value={form.category} onChange={(e) => set({ category: e.target.value })} /></label>
          <label>Photo URL<input type="url" value={form.photoUrl} onChange={(e) => set({ photoUrl: e.target.value })} /></label>
          <div className="row"><button disabled={save.isPending}>Save product</button>{save.isSuccess && <span>Saved</span>}</div>
          <ErrorMessage error={save.error} />
        </form>
        <h3>Variants</h3>
        {product.variants.map((v) => <VariantEditor key={`${v.id}:${v.price}:${v.oldPrice}:${v.stock}`} productId={product.id} variant={v} onDone={onDone} />)}
        <h3>New variant</h3>
        <VariantEditor productId={product.id} onDone={onDone} />
      </div>
    </details>
  );
}

function CreateProduct({ onDone }: { onDone: () => void }) {
  const empty = { name: '', description: '', category: '', photoUrl: '' };
  const [form, setForm] = useState(empty);
  const [variant, setVariant] = useState(emptyVariant);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const create = useMutation({
    mutationFn: () => api('/admin/products', {
      method: 'POST',
      body: { ...form, photoUrl: form.photoUrl || undefined, variants: [toBody(variant)] },
    }),
    onSuccess: () => { setForm(empty); setVariant(emptyVariant); onDone(); },
  });
  return (
    <details>
      <summary>Create a product</summary>
      <form className="form" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
        <label>Name<input required value={form.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label>Description<textarea value={form.description} onChange={(e) => set({ description: e.target.value })} /></label>
        <label>Category (created if new)<input required value={form.category} onChange={(e) => set({ category: e.target.value })} /></label>
        <label>Photo URL<input type="url" value={form.photoUrl} onChange={(e) => set({ photoUrl: e.target.value })} /></label>
        <h3>First variant</h3>
        <VariantFields value={variant} onChange={setVariant} />
        <button className="prominent" disabled={create.isPending}>Create product</button>
        {create.isSuccess && <span>Created</span>}
        <ErrorMessage error={create.error} />
      </form>
    </details>
  );
}

export function ProductsPage() {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const products = useQuery({
    queryKey: ['admin-products', page, search],
    queryFn: () => api<ProductPage>(`/products${query({ page, search, sort: 'newest' })}`),
    placeholderData: (previous) => previous,
  });
  const refresh = () => void client.invalidateQueries();

  return (
    <div className="column">
      <h1>Products</h1>
      <CreateProduct onDone={refresh} />
      <label className="row">Search<input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></label>
      <ErrorMessage error={products.error} />
      {products.isLoading && <p>Loading...</p>}
      {products.data?.items.length === 0 && <p>No products found.</p>}
      {products.data?.items.map((p) => <ProductEditor key={p.id} product={p} onDone={refresh} />)}
      {products.data && <Pager {...products.data} onChange={setPage} />}
    </div>
  );
}
