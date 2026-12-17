import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useParams } from 'react-router';
import { api } from '../../shared/api';
import { money, parseMoney } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';
import type { ManagerOrder, RefundQuote } from '../../shared/types';
import { OrderDetails } from '../orders/OrderDetails';

function RefundForm({ order, onDone }: { order: ManagerOrder; onDone: () => void }) {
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

  const selected = order.items
    .map((line) => ({ orderItemId: line.id, quantity: items[line.id]?.quantity ?? 0 }))
    .filter((item) => item.quantity > 0);
  const quote = useQuery({
    queryKey: ['refund-quote', order.id, order.refundedAmount, selected],
    queryFn: () =>
      api<RefundQuote>(`/manager/orders/${order.id}/refunds/quote`, {
        method: 'POST',
        body: { items: selected },
      }),
    enabled: mode === 'items' && selected.length > 0,
    retry: false,
  });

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
            <thead><tr><th>Item</th><th>Bought</th><th>Already refunded</th><th>Units to refund</th><th>Returned to stock</th></tr></thead>
            <tbody>
              {order.items.map((line) => {
                const left = line.quantity - line.refundedQuantity;
                const quantity = items[line.id]?.quantity ?? 0;
                const canRestock = quantity > 0 && quantity <= line.quantity - line.restockedQuantity;
                return (
                  <tr key={line.id}>
                    <td>{line.variant.product.name} ({line.variant.sku})</td>
                    <td>{line.quantity}</td>
                    <td>{line.refundedQuantity}</td>
                    <td><input type="number" aria-label={`Units to refund, ${line.variant.sku}`} min={0} max={left} disabled={left === 0} value={quantity} onChange={(e) => set(line.id, { quantity: Math.min(left, Math.max(0, Math.trunc(Number(e.target.value)))), restock: false })} /></td>
                    <td><input type="checkbox" aria-label={`Returned to stock, ${line.variant.sku}`} disabled={!canRestock} checked={items[line.id]?.restock ?? false} onChange={(e) => set(line.id, { restock: e.target.checked })} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div>To be refunded: {selected.length === 0 ? money(0) : quote.data ? money(quote.data.amount) : quote.isError ? 'unknown' : 'calculating...'}</div>
          <ErrorMessage error={quote.error} />
        </>
      )}
      <label>Reason<input required maxLength={500} value={reason} onChange={(e) => edit(() => setReason(e.target.value))} /></label>
      <button className="prominent" disabled={refund.isPending || (mode === 'items' && (selected.length === 0 || !quote.data))}>Create refund</button>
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
    queryFn: () => api<ManagerOrder>(`/manager/orders/${id}`),
    refetchInterval: 3000,
  });
  const refresh = () => void client.invalidateQueries({ queryKey });
  const action = useMutation({
    mutationFn: (request: { path: string; body: unknown }) =>
      api<ManagerOrder>(`/manager/orders/${id}${request.path}`, { method: 'POST', body: request.body }),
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
