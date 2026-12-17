import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../shared/api';
import { attributes, money } from '../../shared/format';
import { useSession } from '../../shared/session';
import { ErrorMessage } from '../../shared/ui';
import type { Cart } from '../../shared/types';
import { useCart } from './cart.api';

export function CartPage() {
  const id = useSession('cartId');
  const cart = useCart();
  const client = useQueryClient();
  const [code, setCode] = useState('');
  const change = useMutation({
    mutationFn: (request: { path: string; method: string; body?: unknown }) =>
      api<Cart>(`/carts/${id}${request.path}`, request),
    onSuccess: (data) => client.setQueryData(['cart', id], data),
  });

  if (!id || cart.data === null) return <p>Your cart is empty. <Link to="/">Go to the catalog</Link></p>;
  if (cart.isLoading) return <p>Loading...</p>;
  if (!cart.data) return <ErrorMessage error={cart.error} />;
  const { items, promocode } = cart.data;
  if (items.length === 0) return <p>Your cart is empty. <Link to="/">Go to the catalog</Link></p>;

  return (
    <div className="column">
      <h1>Cart</h1>
      <table>
        <thead>
          <tr><th>Item</th><th>Price</th><th>Quantity</th><th>Availability</th><th>Sum</th><th /></tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.variantId}>
              <td>{item.name}<br />{item.sku} {attributes(item.attributes)}</td>
              <td>
                {money(item.price)}
                {item.priceChanged && <div>Price changed: was {money(item.priceWhenAdded)}</div>}
              </td>
              <td>
                <div className="row">
                  <button disabled={change.isPending || item.quantity <= 1} onClick={() => change.mutate({ path: `/items/${item.variantId}`, method: 'PATCH', body: { quantity: item.quantity - 1 } })}>-</button>
                  <span>{item.quantity}</span>
                  <button disabled={change.isPending || item.quantity >= item.available} onClick={() => change.mutate({ path: `/items/${item.variantId}`, method: 'PATCH', body: { quantity: item.quantity + 1 } })}>+</button>
                </div>
              </td>
              <td>{item.available === 0 ? 'Out of stock' : item.inStock ? `${item.available} left` : `Only ${item.available} left`}</td>
              <td>{money(item.lineTotal)}</td>
              <td><button className="destructive" disabled={change.isPending} onClick={() => change.mutate({ path: `/items/${item.variantId}`, method: 'DELETE' })}>Remove</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {items.some((item) => item.priceChanged) && (
        <div>
          <button disabled={change.isPending} onClick={() => change.mutate({ path: '/accept-prices', method: 'POST', body: {} })}>Accept new prices</button>
        </div>
      )}
      {promocode ? (
        <div className="row">
          <span>Promocode {promocode.code}{promocode.valid ? '' : ` (not applied: ${promocode.error?.message})`}</span>
          <button className="destructive" disabled={change.isPending} onClick={() => change.mutate({ path: '/promocode', method: 'DELETE' })}>Remove promocode</button>
        </div>
      ) : (
        <form className="row" onSubmit={(e) => { e.preventDefault(); change.mutate({ path: '/promocode', method: 'POST', body: { code } }); }}>
          <input placeholder="Promocode" required value={code} onChange={(e) => setCode(e.target.value)} />
          <button disabled={change.isPending}>Apply</button>
        </form>
      )}
      <ErrorMessage error={change.error} />
      <div>
        <div>Subtotal: {money(cart.data.subtotal)}</div>
        <div>Discount: {money(cart.data.discount)}</div>
        <div><b>Total: {money(cart.data.total)}</b></div>
      </div>
      <div><Link className="button prominent" to="/checkout">Go to checkout</Link></div>
    </div>
  );
}
