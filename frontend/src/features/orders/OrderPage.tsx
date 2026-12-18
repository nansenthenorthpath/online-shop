import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { api, query } from '../../shared/api';
import { date } from '../../shared/format';
import type { Order, Payment } from '../../shared/types';
import { Alert, Button, ConfirmDialog, ErrorMessage, ErrorState, Icon, LoadingBlock, PageHeader, Progress, type Step, Stepper, StatusBadge, useToast } from '../../ui';
import { OrderDetails } from './OrderDetails';

function TimeLeft({ from, until }: { from: string; until: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const end = new Date(until).getTime();
  const total = Math.max(1, end - new Date(from).getTime());
  const seconds = Math.max(0, Math.floor((end - now) / 1000));
  if (seconds === 0) return <p className="strong">The time to pay is over.</p>;
  const low = seconds < 120;
  return (
    <div className="stack-sm">
      <span className="muted">Time left to pay</span>
      <span className="countdown" role="timer" aria-label={`${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds left`}>
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </span>
      <Progress label="Time left to pay" value={seconds * 1000} max={total} tone={low ? 'danger' : undefined} />
    </div>
  );
}

function progress(status: Order['status']): Step[] {
  const labels = ['Placed', 'Paid', 'Shipped', 'Delivered'];
  const current = { PENDING_PAYMENT: 1, PAID: 2, SHIPPED: 3, DELIVERED: 4 }[status as 'PAID'] ?? 0;
  return labels.map((label, index) => ({ label, state: index < current ? 'done' : index === current ? 'current' : 'upcoming' }));
}

const closed: Partial<Record<Order['status'], { title: string; text: string }>> = {
  CANCELLED: { title: 'This order was cancelled', text: 'No further payment is needed.' },
  EXPIRED: { title: 'This order expired', text: 'It was not paid in time, so the items were released.' },
  REFUNDED: { title: 'This order was refunded', text: 'The full amount has been returned.' },
};

export function OrderPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const suffix = query({ token: params.get('token') });
  const client = useQueryClient();
  const toast = useToast();
  const queryKey = ['order', id, suffix];
  const order = useQuery({
    queryKey,
    queryFn: () => api<Order>(`/orders/${id}${suffix}`),
    refetchInterval: ({ state }) =>
      !state.data || state.data.status === 'PENDING_PAYMENT' || state.data.payments.some((p) => p.status === 'PENDING') ? 2000 : 10_000,
  });

  const attempt = useRef({ failed: -1, key: '' });
  const [paymentUrl, setPaymentUrl] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const pay = useMutation({
    mutationFn: () => {
      const failed = order.data!.payments.filter((p) => p.status === 'FAILED').length;
      if (attempt.current.failed !== failed) attempt.current = { failed, key: crypto.randomUUID() };
      return api<Payment>(`/orders/${id}/payments${suffix}`, { method: 'POST', body: {}, key: attempt.current.key });
    },
    onSuccess: (payment) => {
      if (payment.paymentUrl) {
        setPaymentUrl(payment.paymentUrl);
        window.open(payment.paymentUrl, '_blank', 'noopener');
      }
      void client.invalidateQueries({ queryKey });
    },
  });
  const cancel = useMutation({
    mutationFn: () => api<Order>(`/orders/${id}/cancel${suffix}`, { method: 'POST', body: {} }),
    onSuccess: () => toast({ title: 'Order cancelled', tone: 'success' }),
    onSettled: () => {
      setConfirming(false);
      return client.invalidateQueries({ queryKey });
    },
  });

  if (order.isLoading) return <LoadingBlock label="Loading your order" rows={4} />;
  if (!order.data) return <ErrorState error={order.error} title="We could not load this order" onRetry={() => void order.refetch()} />;
  const { data } = order;
  const last = data.payments.at(-1);
  const stop = closed[data.status];

  return (
    <div className="stack-lg">
      <PageHeader
        visible
        title={`Order #${data.number}`}
        subtitle={`Placed ${date(data.createdAt)}`}
        actions={<StatusBadge status={data.status} />}
      />

      {stop ? (
        <Alert tone="danger" title={stop.title}><p>{stop.text}</p></Alert>
      ) : (
        <div className="card card-pad"><Stepper label="Order progress" steps={progress(data.status)} /></div>
      )}

      {data.status === 'PENDING_PAYMENT' && (
        <section className="card pay-panel" aria-labelledby="pay-title">
          <h2 id="pay-title">Complete your payment</h2>
          <TimeLeft from={data.createdAt} until={data.expiresAt} />
          {last?.status === 'PENDING' && (
            <Alert tone="info"><p>Waiting for the payment result. This page updates by itself. It can take up to a minute or two.</p><Progress label="Waiting for the payment result" indeterminate /></Alert>
          )}
          {last?.status === 'FAILED' && <Alert tone="danger"><p>The payment failed. You can try again.</p></Alert>}
          <div className="cluster">
            <Button variant="primary" size="lg" icon="card" loading={pay.isPending} onClick={() => pay.mutate()}>
              {pay.isPending ? 'Opening the payment page…' : last?.status === 'FAILED' ? 'Try to pay again' : 'Pay'}
            </Button>
            {paymentUrl && last?.status !== 'FAILED' && (
              <a className="btn btn-tinted btn-lg" href={paymentUrl} target="_blank" rel="noreferrer">Open the payment page<Icon name="external" /></a>
            )}
          </div>
          <ErrorMessage error={pay.error} />
        </section>
      )}

      {data.status === 'PAID' && <Alert tone="success"><p>The order is paid.</p></Alert>}

      <OrderDetails order={data} />

      {(data.status === 'PENDING_PAYMENT' || data.status === 'PAID') && (
        <div className="cluster">
          <Button variant="danger-soft" icon="x" onClick={() => setConfirming(true)}>Cancel order</Button>
        </div>
      )}
      <ErrorMessage error={cancel.error} />

      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Cancel this order?"
        confirmLabel="Yes, cancel order"
        destructive
        loading={cancel.isPending}
        onConfirm={() => cancel.mutate()}
      >
        <p>The order will be closed and this cannot be undone.</p>
      </ConfirmDialog>
    </div>
  );
}
