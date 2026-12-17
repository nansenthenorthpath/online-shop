import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { z } from 'zod';
import { api } from '../../shared/api';
import { money } from '../../shared/format';
import { session } from '../../shared/session';
import { ErrorMessage } from '../../shared/ui';
import type { Address, Checkout, DeliveryOption } from '../../shared/types';
import { useUser } from '../auth/auth.api';
import { useCart } from '../cart/cart.api';

const schema = z.object({
  email: z.email('Enter a valid email'),
  city: z.string().trim().min(1, 'City is required').max(200),
  street: z.string().trim().min(1, 'Street is required').max(300),
  deliveryMethod: z.enum(['COURIER', 'POST', 'PICKUP']),
});
type Values = z.infer<typeof schema>;

const DRAFT = 'checkoutDraft';

function draft(): Partial<Values> {
  try {
    return JSON.parse(sessionStorage.getItem(DRAFT) ?? '{}') as Partial<Values>;
  } catch {
    return {};
  }
}

export function CheckoutPage() {
  const { user, isLoading } = useUser();
  if (isLoading) return <p>Loading...</p>;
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

  if (cart.isLoading || delivery.isLoading) return <p>Loading...</p>;
  if (cart.error || !delivery.data) return <ErrorMessage error={cart.error ?? delivery.error} />;
  if (!cart.data || cart.data.items.length === 0) {
    return <p>Your cart is empty. <Link to="/">Go to the catalog</Link></p>;
  }
  const { errors } = form.formState;
  const deliveryCost = delivery.data.find((option) => option.method === method)?.cost ?? 0;

  return (
    <div className="column">
      <h1>Checkout</h1>
      {addresses.data && addresses.data.length > 0 && (
        <label className="row">Saved address
          <select defaultValue="" onChange={(e) => {
            const address = addresses.data.find((a) => a.id === e.target.value);
            if (!address) return;
            form.setValue('city', address.city, { shouldValidate: true });
            form.setValue('street', address.street, { shouldValidate: true });
          }}>
            <option value="">Choose...</option>
            {addresses.data.map((a) => <option key={a.id} value={a.id}>{a.city}, {a.street}</option>)}
          </select>
        </label>
      )}
      <form className="form" noValidate onSubmit={form.handleSubmit((values) => place.mutate(values))}>
        <label>Email<input type="email" {...form.register('email')} />{errors.email && <span>{errors.email.message}</span>}</label>
        <label>City<input {...form.register('city')} />{errors.city && <span>{errors.city.message}</span>}</label>
        <label>Street<input {...form.register('street')} />{errors.street && <span>{errors.street.message}</span>}</label>
        <label>Delivery
          <select {...form.register('deliveryMethod')}>
            {delivery.data.map((option) => <option key={option.method} value={option.method}>{option.method} ({money(option.cost)})</option>)}
          </select>
        </label>
        <div>
          <div>Items: {money(cart.data.subtotal)}</div>
          <div>Discount: {money(cart.data.discount)}</div>
          <div>Delivery: {money(deliveryCost)}</div>
          <div><b>Total: {money(cart.data.total + deliveryCost)}</b></div>
        </div>
        <button className="prominent" disabled={place.isPending}>{place.isPending ? 'Placing the order...' : 'Place order'}</button>
      </form>
      <ErrorMessage error={place.error} />
      {place.error && <p><Link to="/cart">Back to the cart</Link> (what you typed here is kept)</p>}
    </div>
  );
}
