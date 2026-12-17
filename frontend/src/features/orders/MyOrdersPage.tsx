import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../../shared/api';
import { date, money } from '../../shared/format';
import { ErrorMessage, Pager } from '../../shared/ui';
import type { Order, Page } from '../../shared/types';

export function MyOrdersPage() {
  const [page, setPage] = useState(1);
  const orders = useQuery({ queryKey: ['my-orders', page], queryFn: () => api<Page<Order>>(`/me/orders?page=${page}`) });

  if (orders.isLoading) return <p>Loading...</p>;
  if (!orders.data) return <ErrorMessage error={orders.error} />;
  return (
    <div className="column">
      <h1>My orders</h1>
      {orders.data.items.length === 0 ? <p>You have no orders yet.</p> : (
        <table>
          <thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Total</th></tr></thead>
          <tbody>
            {orders.data.items.map((o) => (
              <tr key={o.id}>
                <td><Link to={`/orders/${o.id}`}>#{o.number}</Link></td>
                <td>{date(o.createdAt)}</td>
                <td><span className="badge" data-status={o.status}>{o.status}</span></td>
                <td>{money(o.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Pager {...orders.data} onChange={setPage} />
    </div>
  );
}
