import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { api } from '../../shared/api';
import { attributes, money } from '../../shared/format';
import { required } from '../../shared/form';
import { useSession } from '../../shared/session';
import type { Cart } from '../../shared/types';
import { Alert, Badge, Button, EmptyState, ErrorMessage, ErrorState, Icon, LinkButton, LoadingBlock, PageHeader, ProductImage, Quantity, Stepper, useToast } from '../../ui';
import { useCart } from './cart.api';

const schema = z.object({ code: required('Promocode').max(64) });

export const checkoutSteps = (current: 0 | 1 | 2) =>
  ['Cart', 'Details', 'Payment'].map((label, index) => ({ label, state: index < current ? ('done' as const) : index === current ? ('current' as const) : ('upcoming' as const) }));

function Empty() {
  return (
    <>
      <PageHeader title="Cart" />
      <div className="card">
        <EmptyState icon="bag" title="Your cart is empty" actions={<LinkButton to="/" variant="primary">Continue shopping</LinkButton>}>
        </EmptyState>
      </div>
    </>
  );
}

export function CartPage() {
  const id = useSession('cartId');
  const cart = useCart();
  const client = useQueryClient();
  const toast = useToast();
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { code: '' },
  });
  const change = useMutation({
    mutationFn: (request: { path: string; method: string; body?: unknown; done?: string }) =>
      api<Cart>(`/carts/${id}${request.path}`, request),
    onSuccess: (data, request) => {
      client.setQueryData(['cart', id], data);
      if (request.done) toast({ title: request.done, tone: 'success' });
      if (request.path === '/promocode' && request.method === 'POST') form.reset();
    },
  });

  if (!id || cart.data === null) return <Empty />;
  if (cart.isLoading) return <LoadingBlock label="Loading your cart" />;
  if (!cart.data) return <ErrorState error={cart.error} onRetry={() => void cart.refetch()} />;
  const { items, promocode } = cart.data;
  if (items.length === 0) return <Empty />;
  const busy = change.isPending;
  const unavailable = items.some((item) => item.available < item.quantity);

  return (
    <div className="stack-lg">
      <PageHeader title="Cart" />
      <Stepper label="Checkout progress" steps={checkoutSteps(0)} />

      <div className="split">
        <div className="stack">
          {items.some((item) => item.priceChanged) && (
            <Alert
              tone="warning"
              title="Some prices have changed"
              action={<Button size="sm" disabled={busy} onClick={() => change.mutate({ path: '/accept-prices', method: 'POST', body: {}, done: 'New prices accepted' })}>Accept new prices</Button>}
            >
              Review the updated prices below before you continue.
            </Alert>
          )}
          {unavailable && <Alert tone="danger" title="Some items are no longer available in this quantity">Lower the quantity or remove them to continue.</Alert>}

          <ul className="card divided" aria-label="Cart items">
            {items.map((item) => (
              <li key={item.variantId} className="line">
                <ProductImage src={null} name={item.name} />
                <div className="line-main">
                  <span className="name">{item.name}</span>
                  <span className="small muted">{item.sku}{Object.keys(item.attributes).length > 0 && ` · ${attributes(item.attributes)}`}</span>
                  {item.priceChanged && <span className="small"><Badge tone="warning" plain>Price changed</Badge> was {money(item.priceWhenAdded)}</span>}
                  {item.available === 0 ? <span className="small"><Badge tone="danger">Out of stock</Badge></span> : item.available < item.quantity ? <span className="small"><Badge tone="warning">Only {item.available} left</Badge></span> : null}
                  <div className="line-controls">
                    <Quantity
                      label={`Quantity of ${item.name}`}
                      value={item.quantity}
                      max={item.available}
                      disabled={busy}
                      onChange={(quantity) => change.mutate({ path: `/items/${item.variantId}`, method: 'PATCH', body: { quantity } })}
                    />
                    <Button size="sm" variant="plain" icon="trash" disabled={busy} onClick={() => change.mutate({ path: `/items/${item.variantId}`, method: 'DELETE', done: `${item.name} removed` })}>
                      Remove<span className="visually-hidden"> {item.name}</span>
                    </Button>
                  </div>
                </div>
                <div className="line-side">
                  <span className="price">{money(item.lineTotal)}</span>
                  {item.quantity > 1 && <span className="small muted">{money(item.price)} each</span>}
                </div>
              </li>
            ))}
          </ul>
          <ErrorMessage error={change.error} />
        </div>

        <aside className="summary stack" aria-label="Order summary">
          <div className="card card-pad stack">
            <h2>Summary</h2>
            {promocode ? (
              <div className="stack-sm">
                <div className="cluster-between">
                  <span className="cluster"><Icon name="tag" /><span className="strong">{promocode.code}</span>{promocode.valid ? <Badge tone="success">Applied</Badge> : <Badge tone="danger">Not applied</Badge>}</span>
                  <Button size="sm" variant="plain" disabled={busy} onClick={() => change.mutate({ path: '/promocode', method: 'DELETE', done: 'Promocode removed' })}>Remove<span className="visually-hidden"> promocode</span></Button>
                </div>
                {!promocode.valid && promocode.error && <span className="field-error" role="alert">{promocode.error.message}</span>}
              </div>
            ) : (
              <form className="promo-form" noValidate onSubmit={form.handleSubmit((body) => change.mutate({ path: '/promocode', method: 'POST', body, done: 'Promocode applied' }))}>
                <label className="field-label" htmlFor="promo">Promocode</label>
                <div className="input-affix">
                  <input id="promo" className="input" placeholder="Enter code" autoComplete="off" aria-invalid={form.formState.errors.code ? true : undefined} aria-describedby={form.formState.errors.code ? 'promo-error' : undefined} {...form.register('code')} />
                  <Button type="submit" variant="primary" loading={busy && change.variables?.path === '/promocode'}>Apply</Button>
                </div>
                {form.formState.errors.code && <span id="promo-error" className="field-error" role="alert">{form.formState.errors.code.message}</span>}
              </form>
            )}
            <dl className="kv">
              <dt>Subtotal</dt><dd>{money(cart.data.subtotal)}</dd>
              {cart.data.discount > 0 && (<><dt>Discount</dt><dd>−{money(cart.data.discount)}</dd></>)}
              <dt>Delivery</dt><dd className="muted">Calculated at checkout</dd>
            </dl>
            <dl className="kv kv-total">
              <dt className="strong">Total</dt><dd className="total">{money(cart.data.total)}</dd>
            </dl>
            <LinkButton to="/checkout" variant="primary" size="lg" block>Go to checkout</LinkButton>
            <LinkButton to="/" variant="plain" block>Continue shopping</LinkButton>
          </div>
        </aside>
      </div>
    </div>
  );
}
