import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../shared/api';
import { date, money } from '../../shared/format';
import type { OrderPage } from '../../shared/types';
import { EmptyState, ErrorState, LinkButton, LoadingBlock, PageHeader, Pager, StatusBadge } from '../../ui';

export function MyOrdersPage() {
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ['my-orders', page],
    queryFn: () => api<OrderPage>(`/me/orders?page=${page}`),
    placeholderData: (previous) => previous,
  });

  if (orders.isLoading) return <LoadingBlock label="Loading your orders" />;
  if (!orders.data) return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />;
  return (
    <div className="stack">
      <PageHeader title="My orders" />
      {orders.data.items.length === 0 ? (
        <div className="card">
          <EmptyState icon="package" title="No orders yet" actions={<LinkButton to="/" variant="primary">Start shopping</LinkButton>}>
          </EmptyState>
        </div>
      ) : (
        <>
          <div className="card order-table">
            <div className="table-wrap">
              <table className="table table-hover">
                <thead><tr><th>Order</th><th>Date</th><th>Status</th><th className="num">Total</th></tr></thead>
                <tbody>
                  {orders.data.items.map((o) => (
                    <tr key={o.id}>
                      <td><Link className="strong" to={`/orders/${o.id}`}>#{o.number}</Link></td>
                      <td>{date(o.createdAt)}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="num">{money(o.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <ul className="card divided order-cards" aria-label="Orders">
            {orders.data.items.map((o) => (
              <li key={o.id}>
                <Link className="order-line order-link" to={`/orders/${o.id}`}>
                  <span className="grow"><span className="cell-title">Order #{o.number}</span><span className="cell-sub" style={{ display: 'block' }}>{date(o.createdAt)}</span></span>
                  <span className="stack-sm" style={{ alignItems: 'flex-end' }}><span className="price">{money(o.total)}</span><StatusBadge status={o.status} /></span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      <Pager {...orders.data} onChange={setPage} />
    </div>
  );
}
