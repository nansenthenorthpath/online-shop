import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { FieldError, money as moneyField, required } from '../../shared/form';
import { useParams } from 'react-router';
import { api } from '../../shared/api';
import { money } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';
import type { ManagerOrder, RefundQuote } from '../../shared/types';
import { OrderDetails } from '../orders/OrderDetails';

const schema = z
  .object({
    mode: z.enum(['amount', 'items']),
    amount: z.string(),
    reason: required('Reason').max(500),
    items: z.array(z.object({ orderItemId: z.string(), quantity: z.number().int().min(0), restock: z.boolean() })),
  })
  .transform(({ mode, amount, reason, items }, ctx) => {
    if (mode === 'items') {
      return { reason, items: items.filter((item) => item.quantity > 0) };
    }
    const parsed = moneyField.safeParse(amount);
    if (!parsed.success || parsed.data < 1) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Enter an amount above 0, like 123.45' });
      return z.NEVER;
    }
    return { reason, amount: parsed.data };
  });

function RefundForm({ order, onDone }: { order: ManagerOrder; onDone: () => void }) {
  const key = useRef<string>(crypto.randomUUID());
  const empty = () => ({
    mode: 'amount' as 'amount' | 'items',
    amount: '',
    reason: '',
    items: order.items.map((line) => ({ orderItemId: line.id, quantity: 0, restock: false })),
  });
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: empty(),
  });
  const { errors } = form.formState;
  const refund = useMutation({
    mutationFn: (body: z.output<typeof schema>) =>
      api(`/manager/orders/${order.id}/refunds`, { method: 'POST', key: key.current, body }),
    onSuccess: () => {
      key.current = crypto.randomUUID();
      form.reset({ ...empty(), mode: form.getValues('mode') });
      onDone();
    },
  });

  const { reset: resetRefund } = refund;
  useEffect(
    () =>
      form.subscribe({
        formState: { values: true },
        callback: () => {
          key.current = crypto.randomUUID();
          resetRefund();
        },
      }),
    [form, resetRefund],
  );

  const [mode, items] = useWatch({ control: form.control, name: ['mode', 'items'] });
  const selected = items
    .filter((item) => item.quantity > 0)
    .map(({ orderItemId, quantity }) => ({ orderItemId, quantity }));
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
    <form className="form" noValidate onSubmit={form.handleSubmit((body) => refund.mutate(body))}>
      <h2>Refund</h2>
      <div>Available to refund: {money(order.total - order.refundedAmount)}</div>
      <label>Refund by
        <select {...form.register('mode')}>
          <option value="amount">Amount</option>
          <option value="items">Items</option>
        </select>
      </label>
      {mode === 'amount' ? (
        <label>Amount, UAH<input {...form.register('amount')} /><FieldError error={errors.amount} /></label>
      ) : (
        <>
          <table>
            <thead><tr><th>Item</th><th>Bought</th><th>Already refunded</th><th>Units to refund</th><th>Returned to stock</th></tr></thead>
            <tbody>
              {order.items.map((line, index) => {
                const left = line.quantity - line.refundedQuantity;
                const quantity = items[index]?.quantity ?? 0;
                const canRestock = quantity > 0 && quantity <= line.quantity - line.restockedQuantity;
                return (
                  <tr key={line.id}>
                    <td>{line.variant.product.name} ({line.variant.sku})</td>
                    <td>{line.quantity}</td>
                    <td>{line.refundedQuantity}</td>
                    <td><input type="number" aria-label={`Units to refund, ${line.variant.sku}`} min={0} max={left} disabled={left === 0} value={quantity} onChange={(e) => form.setValue(`items.${index}`, { orderItemId: line.id, quantity: Math.min(left, Math.max(0, Math.trunc(Number(e.target.value)))), restock: false })} /></td>
                    <td><input type="checkbox" aria-label={`Returned to stock, ${line.variant.sku}`} disabled={!canRestock} checked={items[index]?.restock ?? false} onChange={(e) => form.setValue(`items.${index}.restock`, e.target.checked)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div>To be refunded: {selected.length === 0 ? money(0) : quote.data ? money(quote.data.amount) : quote.isError ? 'unknown' : 'calculating...'}</div>
          <ErrorMessage error={quote.error} />
        </>
      )}
      <label>Reason<input maxLength={500} {...form.register('reason')} /><FieldError error={errors.reason} /></label>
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
