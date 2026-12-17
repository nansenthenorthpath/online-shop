import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { api, query } from '../../shared/api';
import { ErrorMessage } from '../../shared/ui';
import type { Order, Payment } from '../../shared/types';
import { OrderDetails } from './OrderDetails';

function TimeLeft({ until }: { until: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  if (seconds === 0) return <p>The time to pay is over.</p>;
  return <p>Time left to pay: {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>;
}

export function OrderPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const suffix = query({ token: params.get('token') });
  const client = useQueryClient();
  const queryKey = ['order', id, suffix];
  const order = useQuery({
    queryKey,
    queryFn: () => api<Order>(`/orders/${id}${suffix}`),
    refetchInterval: ({ state }) =>
      !state.data || state.data.status === 'PENDING_PAYMENT' || state.data.payments.some((p) => p.status === 'PENDING') ? 2000 : 10_000,
  });

  const attempt = useRef({ failed: -1, key: '' });
  const [paymentUrl, setPaymentUrl] = useState<string>();
  const pay = useMutation({
    mutationFn: () => {
      const failed = order.data!.payments.filter((p) => p.status === 'FAILED').length;
      if (attempt.current.failed !== failed) attempt.current = { failed, key: crypto.randomUUID() };
      return api<Payment>(`/orders/${id}/payments`, { method: 'POST', body: {}, key: attempt.current.key });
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
    onSettled: () => client.invalidateQueries({ queryKey }),
  });

  if (order.isLoading) return <p>Loading...</p>;
  if (!order.data) return <ErrorMessage error={order.error} />;
  const { data } = order;
  const last = data.payments.at(-1);

  return (
    <div className="column">
      <h1>Order #{data.number}</h1>
      {data.status === 'PENDING_PAYMENT' && (
        <div className="column">
          <TimeLeft until={data.expiresAt} />
          {last?.status === 'PENDING' && <p>Waiting for the payment result. This page updates by itself. It can take up to a minute or two.</p>}
          {last?.status === 'FAILED' && <p>The payment failed. You can try again.</p>}
          <div className="row">
            <button className="prominent" disabled={pay.isPending} onClick={() => pay.mutate()}>{pay.isPending ? 'Opening the payment page...' : last?.status === 'FAILED' ? 'Try to pay again' : 'Pay'}</button>
            {paymentUrl && last?.status !== 'FAILED' && <a href={paymentUrl} target="_blank" rel="noreferrer">Open the payment page</a>}
          </div>
          <ErrorMessage error={pay.error} />
        </div>
      )}
      {data.status === 'PAID' && <p>The order is paid.</p>}
      {(data.status === 'PENDING_PAYMENT' || data.status === 'PAID') && (
        <div>
          <button className="destructive" disabled={cancel.isPending} onClick={() => { if (confirm('Cancel this order?')) cancel.mutate(); }}>Cancel order</button>
        </div>
      )}
      <ErrorMessage error={cancel.error} />
      <OrderDetails order={data} />
    </div>
  );
}
