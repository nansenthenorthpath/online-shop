import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { api } from '../../shared/api';
import { attributes, money } from '../../shared/format';
import { session } from '../../shared/session';
import type { Address, Checkout, DeliveryOption } from '../../shared/types';
import { Button, EmptyState, ErrorMessage, ErrorState, Icon, LinkButton, LoadingBlock, OptionCard, PageHeader, Stepper, TextField } from '../../ui';
import { useUser } from '../auth/auth.api';
import { checkoutSteps } from '../cart/CartPage';
import { useCart } from '../cart/cart.api';

const schema = z.object({
  email: z.email('Enter a valid email'),
  city: z.string().trim().min(1, 'City is required').max(200),
  street: z.string().trim().min(1, 'Street is required').max(300),
  deliveryMethod: z.enum(['COURIER', 'POST', 'PICKUP']),
});
type Values = z.infer<typeof schema>;

const DRAFT = 'checkoutDraft';

const methods: Record<DeliveryOption['method'], { title: string; description: string }> = {
  COURIER: { title: 'Courier', description: 'Delivered to your door' },
  POST: { title: 'Post office', description: 'Collect from your post office' },
  PICKUP: { title: 'Pickup', description: 'Collect it yourself' },
};

function draft(): Partial<Values> {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}') as Partial<Values>;
  } catch {
    return {};
  }
}

export function CheckoutPage() {
  const { user, isLoading } = useUser();
  if (isLoading) return <LoadingBlock label="Loading checkout" />;
  return <CheckoutForm email={user?.email} signedIn={!!user} />;
}

function CheckoutForm({ email, signedIn }: { email?: string; signedIn: boolean }) {
  const navigate = useNavigate();
  const client = useQueryClient();
  const cart = useCart();
  const key = useRef<string>(crypto.randomUUID());
  const delivery = useQuery({
    queryKey: ['delivery-options'],
    queryFn: () => api<DeliveryOption[]>('/delivery-options'),
    staleTime: Infinity,
  });
  const addresses = useQuery({
    queryKey: ['addresses'],
    queryFn: () => api<Address[]>('/me/addresses'),
    enabled: signedIn,
  });
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { email: email ?? '', city: '', street: '', deliveryMethod: 'COURIER', ...draft() },
  });
  const { watch } = form;
  useEffect(() => {
    const subscription = watch((values) => sessionStorage.setItem(DRAFT, JSON.stringify(values)));
    return () => subscription.unsubscribe();
  }, [watch]);
  const method = form.watch('deliveryMethod');
  const city = form.watch('city');
  const street = form.watch('street');

  const place = useMutation({
    mutationFn: ({ city, street, ...values }: Values) =>
      api<Checkout>('/orders', {
        method: 'POST',
        key: key.current,
        body: { ...values, cartId: session.get('cartId'), address: { city, street } },
      }),
    onSuccess: (order) => {
      sessionStorage.removeItem(DRAFT);
      navigate(`/orders/${order.id}?token=${encodeURIComponent(order.accessToken)}`, { replace: true });
      session.set('cartId', null);
      client.removeQueries({ queryKey: ['cart'] });
    },
  });

  if (cart.isLoading || delivery.isLoading) return <LoadingBlock label="Loading checkout" />;
  if (cart.error || !delivery.data) return <ErrorState error={cart.error ?? delivery.error} onRetry={() => { void cart.refetch(); void delivery.refetch(); }} />;
  if (!cart.data || cart.data.items.length === 0) {
    return (
      <>
        <PageHeader title="Checkout" />
        <div className="card">
          <EmptyState icon="bag" title="Your cart is empty" actions={<LinkButton to="/" variant="primary">Continue shopping</LinkButton>}>
          </EmptyState>
        </div>
      </>
    );
  }
  const { errors } = form.formState;
  const deliveryCost = delivery.data.find((option) => option.method === method)?.cost ?? 0;
  const savedMatch = addresses.data?.find((a) => a.city === city && a.street === street)?.id;

  return (
    <div className="stack-lg">
      <PageHeader title="Checkout" />
      <Stepper label="Checkout progress" steps={checkoutSteps(1)} />

      <form id="checkout" noValidate className="split" onSubmit={form.handleSubmit((values) => place.mutate(values))}>
        <div className="stack-lg">
          <section className="card card-pad form-section" aria-labelledby="contact-title">
            <h2 id="contact-title">Contact</h2>
            <TextField label="Email" type="email" autoComplete="email" hint="We send the order link and payment updates here." error={errors.email} {...form.register('email')} />
            {!signedIn && <p className="small muted">Have an account? <Link to="/login" state={{ from: '/checkout' }}>Log in</Link> to reuse saved addresses and see your orders.</p>}
          </section>

          <section className="card card-pad form-section" aria-labelledby="delivery-title">
            <h2 id="delivery-title">Delivery method</h2>
            <div className="option-grid" role="radiogroup" aria-labelledby="delivery-title">
              {delivery.data.map((option) => (
                <OptionCard
                  key={option.method}
                  value={option.method}
                  title={methods[option.method].title}
                  description={methods[option.method].description}
                  trailing={option.cost === 0 ? 'Free' : money(option.cost)}
                  {...form.register('deliveryMethod')}
                />
              ))}
            </div>
          </section>

          <section className="card card-pad form-section" aria-labelledby="address-title">
            <h2 id="address-title">Delivery address</h2>
            {addresses.data && addresses.data.length > 0 && (
              <div className="stack-sm">
                <span className="field-label" id="saved-title">Saved addresses</span>
                <div className="chip-row wrap" role="group" aria-labelledby="saved-title">
                  {addresses.data.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      className="chip"
                      aria-pressed={savedMatch === a.id}
                      onClick={() => {
                        form.setValue('city', a.city, { shouldValidate: true });
                        form.setValue('street', a.street, { shouldValidate: true });
                      }}
                    >
                      <Icon name="pin" />{a.city}, {a.street}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="form-grid">
              <TextField label="City" autoComplete="address-level2" error={errors.city} {...form.register('city')} />
              <TextField label="Street and number" autoComplete="street-address" error={errors.street} {...form.register('street')} />
            </div>
          </section>
        </div>

        <aside className="summary" aria-label="Order summary">
          <div className="card card-pad stack">
            <h2>Order summary</h2>
            <ul className="mini-lines">
              {cart.data.items.map((item) => (
                <li key={item.variantId}>
                  <span>{item.name}{Object.keys(item.attributes).length > 0 && <small className="muted"> · {attributes(item.attributes)}</small>} <span className="muted">× {item.quantity}</span></span>
                  <span className="num">{money(item.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <dl className="kv">
              <dt>Items</dt><dd>{money(cart.data.subtotal)}</dd>
              {cart.data.discount > 0 && (<><dt>Discount</dt><dd>−{money(cart.data.discount)}</dd></>)}
              <dt>Delivery</dt><dd>{deliveryCost === 0 ? 'Free' : money(deliveryCost)}</dd>
            </dl>
            <dl className="kv kv-total">
              <dt className="strong">Total</dt><dd className="total">{money(cart.data.total + deliveryCost)}</dd>
            </dl>
            <Button type="submit" variant="primary" size="lg" block loading={place.isPending}>{place.isPending ? 'Placing the order…' : 'Place order'}</Button>
            <p className="small muted cluster"><Icon name="lock" />You will pay on the next step.</p>
            <ErrorMessage error={place.error} />
            {place.error && <p className="small"><Link to="/cart">Back to the cart</Link> · what you typed here is kept</p>}
          </div>
        </aside>
      </form>
    </div>
  );
}
