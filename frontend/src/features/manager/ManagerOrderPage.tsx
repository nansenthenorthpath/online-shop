import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../../shared/api';
import { money, parseMoney } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';
import type { Order } from '../../shared/types';
import { OrderDetails } from '../orders/OrderDetails';

function RefundForm({ order, onDone }: { order: Order; onDone: () => void }) {
  const key = useRef<string>(crypto.randomUUID());
  const [mode, setMode] = useState<'amount' | 'items'>('amount');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [items, setItems] = useState<Record<string, { quantity: number; restock: boolean }>>({});
  const refund = useMutation({
    mutationFn: () =>
      api(`/manager/orders/${order.id}/refunds`, {
        method: 'POST',
        key: key.current,
        body: mode === 'amount'
          ? { reason, amount: parseMoney(amount) }
          : {
              reason,
              items: Object.entries(items)
                .filter(([, item]) => item.quantity > 0)
                .map(([orderItemId, item]) => ({ orderItemId, ...item })),
            },
      }),
    onSuccess: () => {
      key.current = crypto.randomUUID();
      setAmount('');
      setReason('');
      setItems({});
      onDone();
    },
  });
  const edit = (fn: () => void) => {
    key.current = crypto.randomUUID();
    refund.reset();
    fn();
  };
  const set = (id: string, patch: Partial<{ quantity: number; restock: boolean }>) =>
    edit(() => setItems({ ...items, [id]: { ...(items[id] ?? { quantity: 0, restock: false }), ...patch } }));

  const estimate = order.items.reduce(
    (sum, line) => sum + Math.floor(((line.price * line.quantity - line.discount) * (items[line.id]?.quantity ?? 0)) / line.quantity),
    0,
  );

  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); refund.mutate(); }}>
      <h2>Refund</h2>
      <div>Available to refund: {money(order.total - order.refundedAmount)}</div>
      <label>Refund by
        <select value={mode} onChange={(e) => edit(() => setMode(e.target.value as 'amount' | 'items'))}>
          <option value="amount">Amount</option>
          <option value="items">Items</option>
        </select>
      </label>
      {mode === 'amount' ? (
        <label>Amount, UAH<input required value={amount} onChange={(e) => edit(() => setAmount(e.target.value))} /></label>
      ) : (
        <>
          <table>
            <thead><tr><th>Item</th><th>Bought</th><th>Units to refund</th><th>Returned to stock</th></tr></thead>
            <tbody>
              {order.items.map((line) => (
                <tr key={line.id}>
                  <td>{line.variant.product.name} ({line.variant.sku})</td>
                  <td>{line.quantity}</td>
                  <td><input type="number" min={0} max={line.quantity} value={items[line.id]?.quantity ?? 0} onChange={(e) => set(line.id, { quantity: Number(e.target.value) })} /></td>
                  <td><input type="checkbox" checked={items[line.id]?.restock ?? false} onChange={(e) => set(line.id, { restock: e.target.checked })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div>To be refunded: about {money(estimate)}</div>
        </>
      )}
      <label>Reason<input required maxLength={500} value={reason} onChange={(e) => edit(() => setReason(e.target.value))} /></label>
      <button className="prominent" disabled={refund.isPending}>Create refund</button>
      <ErrorMessage error={refund.error} />
    </form>
  );
}

export function ManagerOrderPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const queryKey = ['manager-order', id];
  const order = useQuery({
    queryKey,
    queryFn: () => api<Order>(`/manager/orders/${id}`),
    refetchInterval: 3000,
  });
  const refresh = () => void client.invalidateQueries({ queryKey });
  const action = useMutation({
    mutationFn: (request: { path: string; body: unknown }) =>
      api<Order>(`/manager/orders/${id}${request.path}`, { method: 'POST', body: request.body }),
    onSettled: refresh,
  });

  if (order.isLoading) return <p>Loading...</p>;
  if (!order.data) return <ErrorMessage error={order.error} />;
  const { status } = order.data;

  return (
    <div className="column">
      <h1>Order #{order.data.number}</h1>
      <div className="row">
        {status === 'PAID' && <button disabled={action.isPending} onClick={() => action.mutate({ path: '/status', body: { status: 'SHIPPED' } })}>Mark as shipped</button>}
        {status === 'SHIPPED' && <button disabled={action.isPending} onClick={() => action.mutate({ path: '/status', body: { status: 'DELIVERED' } })}>Mark as delivered</button>}
        {(status === 'PAID' || status === 'PENDING_PAYMENT') && <button className="destructive" disabled={action.isPending} onClick={() => { if (confirm('Cancel this order?')) action.mutate({ path: '/cancel', body: {} }); }}>Cancel order</button>}
      </div>
      <ErrorMessage error={action.error} />
      {['PAID', 'SHIPPED', 'DELIVERED'].includes(status) && <RefundForm order={order.data} onDone={refresh} />}
      <OrderDetails order={order.data} />
    </div>
  );
}
