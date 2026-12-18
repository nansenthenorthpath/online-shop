import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { money as moneyField, required } from '../../shared/form';
import { Link, useParams } from 'react-router';
import { api } from '../../shared/api';
import { money } from '../../shared/format';
import { Button, Checkbox, Icon, ConfirmDialog, Drawer, ErrorMessage, ErrorState, LoadingBlock, PageHeader, Quantity, StatusBadge, TextField, useToast } from '../../ui';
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
  const toast = useToast();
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
      toast({ title: 'Refund created', tone: 'success' });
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
    <form className="stack" noValidate onSubmit={form.handleSubmit((body) => refund.mutate(body))}>
      <dl className="kv"><dt>Available to refund</dt><dd className="strong">{money(order.total - order.refundedAmount)}</dd></dl>
      <div className="segmented" role="group" aria-label="Refund by">
        <button type="button" aria-pressed={mode === 'amount'} onClick={() => form.setValue('mode', 'amount')}>Amount</button>
        <button type="button" aria-pressed={mode === 'items'} onClick={() => form.setValue('mode', 'items')}>Items</button>
      </div>
      {mode === 'amount' ? (
        <TextField label="Amount, UAH" inputMode="decimal" placeholder="0.00" error={errors.amount} {...form.register('amount')} />
      ) : (
        <>
          <ul className="card card-flat divided" aria-label="Items to refund">
            {order.items.map((line, index) => {
              const left = line.quantity - line.refundedQuantity;
              const quantity = items[index]?.quantity ?? 0;
              const canRestock = quantity > 0 && quantity <= line.quantity - line.restockedQuantity;
              return (
                <li key={line.id} className="stack-sm" style={{ padding: 'var(--space-4)' }}>
                  <div>
                    <div className="cell-title">{line.variant.product.name}</div>
                    <div className="cell-sub">{line.variant.sku} · bought {line.quantity} · refunded {line.refundedQuantity}</div>
                  </div>
                  <div className="cluster-between">
                    <Quantity
                      label={`Units to refund, ${line.variant.sku}`}
                      min={0}
                      max={left}
                      value={quantity}
                      disabled={left === 0}
                      onChange={(n) => form.setValue(`items.${index}`, { orderItemId: line.id, quantity: n, restock: false })}
                    />
                    <Checkbox
                      className="check-compact"
                      label="Return to stock"
                      aria-label={`Returned to stock, ${line.variant.sku}`}
                      disabled={!canRestock}
                      checked={items[index]?.restock ?? false}
                      onChange={(e) => form.setValue(`items.${index}.restock`, e.target.checked)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <dl className="kv kv-total">
            <dt className="strong">To be refunded</dt>
            <dd className="total">{selected.length === 0 ? money(0) : quote.data ? money(quote.data.amount) : quote.isError ? 'unknown' : 'calculating…'}</dd>
          </dl>
          <ErrorMessage error={quote.error} />
        </>
      )}
      <TextField label="Reason" maxLength={500} error={errors.reason} {...form.register('reason')} />
      <Button type="submit" variant="primary" loading={refund.isPending} disabled={mode === 'items' && (selected.length === 0 || !quote.data)}>Create refund</Button>
      <ErrorMessage error={refund.error} />
    </form>
  );
}

export function ManagerOrderPage() {
  const { id } = useParams();
  const client = useQueryClient();
  const toast = useToast();
  const [refunding, setRefunding] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const queryKey = ['manager-order', id];
  const order = useQuery({
    queryKey,
    queryFn: () => api<ManagerOrder>(`/manager/orders/${id}`),
    refetchInterval: 3000,
  });
  const refresh = () => void client.invalidateQueries({ queryKey });
  const action = useMutation({
    mutationFn: (request: { path: string; body: unknown; done: string }) =>
      api<ManagerOrder>(`/manager/orders/${id}${request.path}`, { method: 'POST', body: request.body }),
    onSuccess: (_data, request) => toast({ title: request.done, tone: 'success' }),
    onSettled: () => {
      setCancelling(false);
      refresh();
    },
  });

  if (order.isLoading) return <LoadingBlock label="Loading the order" rows={4} />;
  if (!order.data) return <ErrorState error={order.error} onRetry={() => void order.refetch()} />;
  const { status } = order.data;
  const canRefund = ['PAID', 'SHIPPED', 'DELIVERED'].includes(status);

  return (
    <div className="stack-lg">
      <div className="stack-sm">
        <Link to="/manager/orders" className="cluster small"><Icon name="chevronLeft" />All orders</Link>
        <PageHeader
          visible
          title={`Order #${order.data.number}`}
          subtitle={<StatusBadge status={status} />}
          actions={
            <>
              {status === 'PAID' && <Button variant="primary" loading={action.isPending} onClick={() => action.mutate({ path: '/status', body: { status: 'SHIPPED' }, done: 'Marked as shipped' })}>Mark as shipped</Button>}
              {status === 'SHIPPED' && <Button variant="primary" loading={action.isPending} onClick={() => action.mutate({ path: '/status', body: { status: 'DELIVERED' }, done: 'Marked as delivered' })}>Mark as delivered</Button>}
              {canRefund && <Button icon="refresh" onClick={() => setRefunding(true)}>Refund</Button>}
              {(status === 'PAID' || status === 'PENDING_PAYMENT') && <Button variant="danger-soft" onClick={() => setCancelling(true)}>Cancel order</Button>}
            </>
          }
        />
      </div>
      <ErrorMessage error={action.error} />
      <OrderDetails order={order.data} />

      <Drawer open={refunding} onClose={() => setRefunding(false)} title="Create a refund" size="wide">
        {canRefund && <RefundForm order={order.data} onDone={() => { setRefunding(false); refresh(); }} />}
      </Drawer>
      <ConfirmDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        title="Cancel this order?"
        confirmLabel="Yes, cancel order"
        destructive
        loading={action.isPending}
        onConfirm={() => action.mutate({ path: '/cancel', body: {}, done: 'Order cancelled' })}
      >
        <p>The order will be closed and this cannot be undone.</p>
      </ConfirmDialog>
    </div>
  );
}
