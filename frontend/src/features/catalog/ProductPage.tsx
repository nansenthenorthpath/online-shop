import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Fragment, useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { z } from 'zod';
import { api } from '../../shared/api';
import { money } from '../../shared/format';
import { integer } from '../../shared/form';
import type { Product, ProductPage as ProductList } from '../../shared/types';
import { Alert, Badge, Button, Checkbox, ErrorMessage, ErrorState, LinkButton, ProductImage, Quantity, Skeleton, usePageTitle } from '../../ui';
import { useAddToCart } from '../cart/cart.api';
import { useCompare } from './compare';
import { ProductCard } from './ProductCard';

function Related({ product }: { product: Product }) {
  const related = useQuery({
    queryKey: ['products', 'related', product.category.name],
    queryFn: () => api<ProductList>(`/products?category=${encodeURIComponent(product.category.name)}`),
  });
  const items = related.data?.items.filter((p) => p.id !== product.id).slice(0, 4) ?? [];
  if (items.length === 0) return null;
  return (
    <section className="stack" aria-labelledby="related-title">
      <h2 id="related-title">More in {product.category.name}</h2>
      <ul className="product-grid">{items.map((p) => <ProductCard key={p.id} product={p} />)}</ul>
    </section>
  );
}

export function ProductPage() {
  const { id } = useParams();
  const product = useQuery({ queryKey: ['product', id], queryFn: () => api<Product>(`/products/${id}`) });
  const [selected, setSelected] = useState<string>();
  const add = useAddToCart();
  const compare = useCompare();

  const data = product.data;
  const variant = data?.variants.find((v) => v.id === selected) ?? data?.variants.find((v) => v.stock > 0) ?? data?.variants[0];
  const keys = [...new Set(data?.variants.flatMap((v) => Object.keys(v.attributes)) ?? [])].sort();
  const choose = (key: string, value: string) => {
    if (!data || !variant) return;
    const wanted = { ...variant.attributes, [key]: value };
    const exact = data.variants.find((v) => keys.every((k) => v.attributes[k] === wanted[k]));
    const near = data.variants.filter((v) => v.attributes[key] === value);
    const next = exact ?? near.find((v) => v.stock > 0) ?? near[0];
    if (next) setSelected(next.id);
    add.reset();
    form.setValue('quantity', '1');
  };
  const available = (key: string, value: string) =>
    data?.variants.some((v) => v.stock > 0 && v.attributes[key] === value && keys.every((k) => k === key || !variant || v.attributes[k] === variant.attributes[k]));
  const reachable = (key: string, value: string) => data?.variants.some((v) => v.stock > 0 && v.attributes[key] === value);
  const stock = variant?.stock ?? 0;

  const schema = useMemo(
    () => z.object({ quantity: integer('Quantity', 1).pipe(z.number().max(Math.max(stock, 1), `Only ${stock} left`)) }),
    [stock],
  );
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { quantity: '1' },
  });
  const quantity = Number(useWatch({ control: form.control, name: 'quantity' })) || 1;

  usePageTitle(data?.name);

  if (product.isLoading) {
    return (
      <div className="product-layout">
        <Skeleton className="media" style={{ aspectRatio: '1', borderRadius: 28 }} />
        <div className="stack"><Skeleton width="30%" height="1rem" /><Skeleton width="80%" height="2.5rem" /><Skeleton width="40%" height="2rem" /><Skeleton height="6rem" /></div>
      </div>
    );
  }
  if (!data) return <ErrorState error={product.error} title="Product not found" onRetry={() => void product.refetch()} />;

  const savings = variant && variant.oldPrice !== null && variant.oldPrice > variant.price ? variant.oldPrice - variant.price : 0;
  const level = stock === 0 ? 'out' : stock <= 5 ? 'low' : 'in';

  return (
    <div className="stack-lg">
      <div>
        <nav aria-label="Breadcrumb">
          <ol className="breadcrumb">
            <li><Link to="/">Shop</Link></li>
            <li><Link to={`/?category=${encodeURIComponent(data.category.name)}`}>{data.category.name}</Link></li>
            <li aria-current="page">{data.name}</li>
          </ol>
        </nav>
        <div className="product-layout">
          <div className="product-gallery"><ProductImage src={data.photoUrl} name={data.name} /></div>

          <div className="stack">
            <div className="stack-sm">
              <span className="eyebrow">{data.category.name}</span>
              <h1>{data.name}</h1>
            </div>

            {variant ? (
              <div className="product-price">
                {money(variant.price)}
                {variant.oldPrice !== null && variant.oldPrice > variant.price && <s className="price-old">{money(variant.oldPrice)}</s>}
                {savings > 0 && <> <Badge tone="danger" plain>Save {money(savings)}</Badge></>}
              </div>
            ) : null}

            {data.description && <p className="muted">{data.description}</p>}

            {data.variants.length === 0 ? (
              <Alert tone="warning">This product has no variants yet.</Alert>
            ) : (
              keys.length === 0 ? (
                <fieldset className="fieldset-reset stack-sm">
                  <legend className="field-label">Options</legend>
                  <div className="variant-grid" role="radiogroup" aria-label="Product options">
                    {data.variants.map((v) => (
                      <label key={v.id} className="variant-chip">
                        <input type="radio" name="variant" disabled={v.stock === 0} checked={variant?.id === v.id} onChange={() => { setSelected(v.id); add.reset(); form.setValue('quantity', '1'); }} />
                        <span className="strong">{v.sku}</span>
                        <small>{v.stock === 0 ? 'Out of stock' : money(v.price)}</small>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ) : (
                keys.map((key) => {
                  const values = [...new Set(data.variants.map((v) => v.attributes[key]).filter(Boolean))];
                  return (
                    <fieldset key={key} className="fieldset-reset stack-sm">
                      <legend className="field-label">{key.charAt(0).toUpperCase() + key.slice(1)}: <span className="muted" style={{ fontWeight: 400 }}>{variant?.attributes[key]}</span></legend>
                      <div className="variant-grid" role="radiogroup" aria-label={key}>
                        {values.map((value) => (
                          <label key={value} className="variant-chip variant-chip-compact" data-soft={!available(key, value) && reachable(key, value) ? 'true' : undefined}>
                            <input type="radio" name={`attr-${key}`} disabled={!reachable(key, value)} checked={variant?.attributes[key] === value} onChange={() => choose(key, value)} />
                            <span className="strong">{value}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  );
                })
              )
            )}

            {variant && (
              <span className="stock" data-level={level}>
                {stock === 0 ? 'Out of stock' : stock <= 5 ? `Only ${stock} left` : `In stock · ${stock} available`}
              </span>
            )}

            {variant && stock > 0 ? (
              <form noValidate className="stack" onSubmit={form.handleSubmit(({ quantity: n }) => add.mutate({ variantId: variant.id, quantity: n }))}>
                <input type="hidden" {...form.register('quantity')} />
                <div className="cluster">
                  <Quantity label="Quantity" value={quantity} max={stock} onChange={(n) => form.setValue('quantity', String(n), { shouldValidate: true })} />
                  <Button type="submit" variant="primary" size="lg" icon="bag" loading={add.isPending}>Add to cart</Button>
                </div>
                {form.formState.errors.quantity && <span className="field-error" role="alert">{form.formState.errors.quantity.message}</span>}
              </form>
            ) : data.variants.length > 0 ? (
              <Alert tone="warning" title="Not available right now">Check back soon or look at similar products below.</Alert>
            ) : null}

            {add.isSuccess && <LinkButton to="/cart" variant="tinted">View cart and check out</LinkButton>}
            <ErrorMessage error={add.error} />

            <Checkbox label="Add to comparison" checked={compare.has(data.id)} onChange={() => compare.toggle(data.id)} />


            {variant && (
              <div className="card">
                <div className="card-header"><h2 className="filter-title" style={{ margin: 0 }}>Specifications</h2></div>
                <div className="card-body">
                  <dl className="kv">
                    <dt>SKU</dt><dd>{variant.sku}</dd>
                    {Object.entries(variant.attributes).map(([k, v]) => (<Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>))}
                    <dt>Category</dt><dd>{data.category.name}</dd>
                  </dl>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
      <Related product={data} />
    </div>
  );
}

