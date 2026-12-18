import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type UseFormReturn, useForm } from 'react-hook-form';
import { z } from 'zod';
import { api, ApiError, query } from '../../shared/api';
import { money as formatMoney, moneyInput } from '../../shared/format';
import { integer, money, optionalMoney, parseAttributes, required } from '../../shared/form';
import type { Product, ProductPage, Variant } from '../../shared/types';
import { Badge, Button, ConfirmDialog, Drawer, EmptyState, ErrorMessage, ErrorState, LoadingBlock, PageHeader, Pager, ProductImage, TextField, TextareaField, useToast } from '../../ui';

const variantSchema = z.object({
  sku: required('SKU'),
  price: money,
  oldPrice: optionalMoney,
  stock: integer('Stock', 0),
  attributes: z.string().transform(parseAttributes),
});
type VariantInput = z.input<typeof variantSchema>;
type VariantBody = z.output<typeof variantSchema>;

const emptyVariant: VariantInput = { sku: '', price: '', oldPrice: '', stock: '0', attributes: '' };

function toForm(v: Variant): VariantInput {
  return {
    sku: v.sku,
    price: moneyInput(v.price),
    oldPrice: moneyInput(v.oldPrice),
    stock: String(v.stock),
    attributes: Object.entries(v.attributes).map(([k, x]) => `${k}=${x}`).join(', '),
  };
}

function changes(base: Variant, after: VariantBody) {
  const before = variantSchema.parse(toForm(base));
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof VariantBody)[]) {
    if (JSON.stringify(after[key]) !== JSON.stringify(before[key])) patch[key] = after[key];
  }
  if ('stock' in patch) patch.expectedStock = base.stock;
  return patch;
}

function VariantFields({ form }: { form: UseFormReturn<VariantInput, unknown, VariantBody> }) {
  const { errors } = form.formState;
  return (
    <div className="edit-grid">
      <TextField label="SKU" error={errors.sku} {...form.register('sku')} />
      <TextField label="Price, UAH" inputMode="decimal" error={errors.price} {...form.register('price')} />
      <TextField label="Old price, UAH" optional inputMode="decimal" error={errors.oldPrice} {...form.register('oldPrice')} />
      <TextField label="Stock" type="number" min={0} error={errors.stock} {...form.register('stock')} />
      <div style={{ gridColumn: '1 / -1' }}>
        <TextField label="Attributes" optional placeholder="color=red, size=M" hint="Comma-separated key=value pairs" {...form.register('attributes')} />
      </div>
    </div>
  );
}

function VariantEditor({ productId, variant, onDone }: { productId: string; variant?: Variant; onDone: () => void }) {
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const form = useForm<VariantInput, unknown, VariantBody>({
    resolver: zodResolver(variantSchema),
    defaultValues: variant ? toForm(variant) : emptyVariant,
  });
  const save = useMutation({
    mutationFn: (values: VariantBody) => api(variant ? `/admin/variants/${variant.id}` : `/admin/products/${productId}/variants`, {
      method: variant ? 'PATCH' : 'POST',
      body: variant ? changes(variant, values) : values,
    }),
    onSuccess: () => {
      toast({ title: variant ? 'Variant saved' : 'Variant added', tone: 'success' });
      if (!variant) form.reset(emptyVariant);
      onDone();
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/admin/variants/${variant!.id}`, { method: 'DELETE' }),
    onSuccess: () => { setConfirming(false); toast({ title: 'Variant deleted', tone: 'success' }); onDone(); },
  });
  return (
    <form className="variant-block stack" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
      <VariantFields form={form} />
      <div className="cluster">
        <Button type="submit" variant={variant ? 'secondary' : 'primary'} loading={save.isPending}>{variant ? 'Save variant' : 'Add variant'}</Button>
        {variant && <Button variant="danger-soft" icon="trash" onClick={() => setConfirming(true)}>Delete variant</Button>}
      </div>
      <ErrorMessage error={save.error ?? remove.error} />
      {save.error instanceof ApiError && save.error.code === 'STOCK_CHANGED' && (
        <div><Button onClick={onDone}>Load the current stock</Button></div>
      )}
      {variant && (
        <ConfirmDialog open={confirming} onClose={() => setConfirming(false)} title={`Delete variant ${variant.sku}?`} confirmLabel="Delete variant" destructive loading={remove.isPending} onConfirm={() => remove.mutate()}>
          <p>This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </form>
  );
}

const productSchema = z.object({
  name: required('Name'),
  description: z.string(),
  category: required('Category'),
  photoUrl: z.union([z.literal(''), z.url('Enter a valid URL')]),
});
type ProductValues = z.infer<typeof productSchema>;

function ProductFields({ form, categoryLabel }: { form: UseFormReturn<ProductValues>; categoryLabel: string }) {
  const { errors } = form.formState;
  return (
    <>
      <TextField label="Name" error={errors.name} {...form.register('name')} />
      <TextareaField label="Description" optional error={errors.description} {...form.register('description')} />
      <TextField label={categoryLabel} error={errors.category} {...form.register('category')} />
      <TextField label="Photo URL" optional type="url" error={errors.photoUrl} {...form.register('photoUrl')} />
    </>
  );
}

function ProductEditor({ product, onDone }: { product: Product; onDone: () => void }) {
  const toast = useToast();
  const form = useForm<ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: product.name,
      description: product.description,
      category: product.category.name,
      photoUrl: product.photoUrl ?? '',
    },
  });
  const save = useMutation({
    mutationFn: (values: ProductValues) => api(`/admin/products/${product.id}`, {
      method: 'PATCH',
      body: { ...values, photoUrl: values.photoUrl || null },
    }),
    onSuccess: () => { toast({ title: 'Product saved', tone: 'success' }); onDone(); },
  });
  return (
    <div className="stack-lg">
      <form className="stack" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
        <ProductFields form={form} categoryLabel="Category" />
        <div><Button type="submit" variant="primary" loading={save.isPending}>Save product</Button></div>
        <ErrorMessage error={save.error} />
      </form>
      <section className="stack" aria-labelledby="variants-title">
        <h3 id="variants-title">Variants</h3>
        {product.variants.map((v) => <VariantEditor key={`${v.id}:${v.price}:${v.oldPrice}:${v.stock}`} productId={product.id} variant={v} onDone={onDone} />)}
      </section>
      <section className="stack" aria-labelledby="new-variant-title">
        <h3 id="new-variant-title">New variant</h3>
        <VariantEditor productId={product.id} onDone={onDone} />
      </section>
    </div>
  );
}

function CreateProduct({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const form = useForm<ProductValues>({
    resolver: zodResolver(productSchema),
    defaultValues: { name: '', description: '', category: '', photoUrl: '' },
  });
  const variant = useForm<VariantInput, unknown, VariantBody>({
    resolver: zodResolver(variantSchema),
    defaultValues: emptyVariant,
  });
  const create = useMutation({
    mutationFn: ({ values, first }: { values: ProductValues; first: VariantBody }) => api('/admin/products', {
      method: 'POST',
      body: { ...values, photoUrl: values.photoUrl || undefined, variants: [{ ...first, oldPrice: first.oldPrice ?? undefined }] },
    }),
    onSuccess: () => { form.reset(); variant.reset(); toast({ title: 'Product created', tone: 'success' }); onDone(); },
  });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const valid = await Promise.all([form.trigger(), variant.trigger()]);
    if (valid.includes(false)) return;
    create.mutate({
      values: productSchema.parse(form.getValues()),
      first: variantSchema.parse(variant.getValues()),
    });
  };
  return (
    <form className="stack-lg" noValidate onSubmit={submit}>
      <div className="stack">
        <ProductFields form={form} categoryLabel="Category (created if new)" />
      </div>
      <section className="stack" aria-labelledby="first-variant-title">
        <h3 id="first-variant-title">First variant</h3>
        <div className="variant-block"><VariantFields form={variant} /></div>
      </section>
      <div><Button type="submit" variant="primary" loading={create.isPending}>Create product</Button></div>
      <ErrorMessage error={create.error} />
    </form>
  );
}

export function ProductsPage() {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<string>();
  const [creating, setCreating] = useState(false);
  const products = useQuery({
    queryKey: ['admin-products', page, search],
    queryFn: () => api<ProductPage>(`/products${query({ page, search, sort: 'newest' })}`),
    placeholderData: (previous) => previous,
  });
  const refresh = () => void client.invalidateQueries();
  const current = products.data?.items.find((p) => p.id === editing);

  return (
    <div className="stack">
      <PageHeader title="Products" actions={<Button variant="primary" icon="plus" onClick={() => setCreating(true)}>New product</Button>} />
      <TextField label={<span className="visually-hidden">Search products</span>} icon="search" type="search" placeholder="Search products" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      <ErrorMessage error={products.data ? products.error : null} />
      {products.isLoading && <LoadingBlock label="Loading products" rows={5} />}
      {products.error && !products.data && <ErrorState error={products.error} onRetry={() => void products.refetch()} />}
      {products.data?.items.length === 0 && <div className="card"><EmptyState icon="box" title="No products found" /></div>}
      {products.data && products.data.items.length > 0 && (
        <div className="card">
          <div className="table-wrap">
            <table className="table table-hover">
              <thead><tr><th>Product</th><th>Category</th><th className="num">Variants</th><th className="num">Price</th><th className="num">Stock</th><th><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>
                {products.data.items.map((p) => {
                  const prices = p.variants.map((v) => v.price);
                  const stock = p.variants.reduce((sum, v) => sum + v.stock, 0);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="cluster" style={{ flexWrap: 'nowrap' }}>
                          <ProductImage src={p.photoUrl} name={p.name} className="thumb" />
                          <span className="cell-title">{p.name}</span>
                        </div>
                      </td>
                      <td>{p.category.name}</td>
                      <td className="num">{p.variants.length}</td>
                      <td className="num">{prices.length ? (Math.min(...prices) === Math.max(...prices) ? formatMoney(prices[0]) : `${formatMoney(Math.min(...prices))} – ${formatMoney(Math.max(...prices))}`) : '—'}</td>
                      <td className="num">{stock > 0 ? stock : <Badge tone="danger">Out</Badge>}</td>
                      <td className="actions"><Button size="sm" icon="edit" onClick={() => setEditing(p.id)}>Edit<span className="visually-hidden"> {p.name}</span></Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {products.data && <Pager {...products.data} onChange={setPage} />}

      <Drawer open={!!current} onClose={() => setEditing(undefined)} title={current ? `Edit ${current.name}` : 'Edit product'} size="wide">
        {current && <ProductEditor key={current.id} product={current} onDone={refresh} />}
      </Drawer>
      <Drawer open={creating} onClose={() => setCreating(false)} title="New product" size="wide">
        <CreateProduct onDone={() => { setCreating(false); refresh(); }} />
      </Drawer>
    </div>
  );
}
