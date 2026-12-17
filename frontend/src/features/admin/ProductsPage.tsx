import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { type UseFormReturn, useForm } from 'react-hook-form';
import { z } from 'zod';
import { FieldError, integer, money, optionalMoney, parseAttributes, required } from '../../shared/form';
import { api, ApiError, query } from '../../shared/api';
import { moneyInput } from '../../shared/format';
import { ErrorMessage, Pager } from '../../shared/ui';
import type { Product, ProductPage, Variant } from '../../shared/types';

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
    <div className="row">
      <label>SKU<input {...form.register('sku')} /><FieldError error={errors.sku} /></label>
      <label>Price, UAH<input {...form.register('price')} /><FieldError error={errors.price} /></label>
      <label>Old price, UAH<input {...form.register('oldPrice')} /><FieldError error={errors.oldPrice} /></label>
      <label>Stock<input type="number" min={0} {...form.register('stock')} /><FieldError error={errors.stock} /></label>
      <label>Attributes<input placeholder="color=red, size=M" {...form.register('attributes')} /></label>
    </div>
  );
}

function VariantEditor({ productId, variant, onDone }: { productId: string; variant?: Variant; onDone: () => void }) {
  const form = useForm<VariantInput, unknown, VariantBody>({
    resolver: zodResolver(variantSchema),
    defaultValues: variant ? toForm(variant) : emptyVariant,
  });
  const save = useMutation({
    mutationFn: (values: VariantBody) => api(variant ? `/admin/variants/${variant.id}` : `/admin/products/${productId}/variants`, {
      method: variant ? 'PATCH' : 'POST',
      body: variant ? changes(variant, values) : values,
    }),
    onSuccess: () => { if (!variant) form.reset(emptyVariant); onDone(); },
  });
  const remove = useMutation({
    mutationFn: () => api(`/admin/variants/${variant!.id}`, { method: 'DELETE' }),
    onSuccess: onDone,
  });
  return (
    <form className="form" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
      <VariantFields form={form} />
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
      <label>Name<input {...form.register('name')} /><FieldError error={errors.name} /></label>
      <label>Description<textarea {...form.register('description')} /><FieldError error={errors.description} /></label>
      <label>{categoryLabel}<input {...form.register('category')} /><FieldError error={errors.category} /></label>
      <label>Photo URL<input type="url" {...form.register('photoUrl')} /><FieldError error={errors.photoUrl} /></label>
    </>
  );
}

function ProductEditor({ product, onDone }: { product: Product; onDone: () => void }) {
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
    onSuccess: onDone,
  });
  return (
    <details>
      <summary>{product.name} ({product.category.name}, variants: {product.variants.length})</summary>
      <div className="column">
        <form className="form" noValidate onSubmit={form.handleSubmit((values) => save.mutate(values))}>
          <ProductFields form={form} categoryLabel="Category" />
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
    onSuccess: () => { form.reset(); variant.reset(); onDone(); },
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
    <details>
      <summary>Create a product</summary>
      <form className="form" noValidate onSubmit={submit}>
        <ProductFields form={form} categoryLabel="Category (created if new)" />
        <h3>First variant</h3>
        <VariantFields form={variant} />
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
