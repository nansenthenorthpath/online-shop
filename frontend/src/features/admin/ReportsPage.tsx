import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, query } from '../../shared/api';
import { money } from '../../shared/format';
import { ErrorMessage } from '../../shared/ui';

type Sales = { day: string; paidOrders: number; revenue: number; refunds: number; netRevenue: number; averageOrder: number };
type Conversion = { placed: number; paid: number; expired: number; cancelled: number; paidShare: number };
type TopProduct = { id: string; name: string; quantity: number; revenue: number };
type PromocodeStats = { code: string; uses: number; discounts: number; revenue: number };

function useReport<T>(name: string, suffix: string) {
  return useQuery({ queryKey: ['report', name, suffix], queryFn: () => api<T>(`/admin/reports/${name}${suffix}`) });
}

export function ReportsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const suffix = query({
    from: from && new Date(`${from}T00:00:00`).toISOString(),
    to: to && new Date(`${to}T23:59:59.999`).toISOString(),
  });
  const sales = useReport<Sales[]>('sales', suffix);
  const conversion = useReport<Conversion>('conversion', suffix);
  const top = useReport<TopProduct[]>('top-products', suffix);
  const promocodes = useReport<PromocodeStats[]>('promocodes', suffix);

  return (
    <div className="column">
      <h1>Reports</h1>
      <div className="row">
        <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {!from && <span>Showing the last 30 days.</span>}
      </div>
      <ErrorMessage error={sales.error ?? conversion.error ?? top.error ?? promocodes.error} />
      <section>
        <h2>Conversion</h2>
        {conversion.data ? (
          <ul>
            <li>Placed: {conversion.data.placed}</li>
            <li>Paid: {conversion.data.paid}</li>
            <li>Expired: {conversion.data.expired}</li>
            <li>Cancelled: {conversion.data.cancelled}</li>
            <li>Paid share: {(conversion.data.paidShare * 100).toFixed(2)}%</li>
          </ul>
        ) : <p>{conversion.isLoading ? 'Loading...' : 'No data.'}</p>}
      </section>
      <section>
        <h2>Sales by day</h2>
        {sales.data?.length ? (
          <table>
            <thead><tr><th>Day</th><th>Paid orders</th><th>Revenue</th><th>Refunds</th><th>Net revenue</th><th>Average order</th></tr></thead>
            <tbody>{sales.data.map((r) => (
              <tr key={r.day}><td>{r.day}</td><td>{r.paidOrders}</td><td>{money(r.revenue)}</td><td>{money(r.refunds)}</td><td>{money(r.netRevenue)}</td><td>{money(r.averageOrder)}</td></tr>
            ))}</tbody>
          </table>
        ) : <p>{sales.isLoading ? 'Loading...' : 'No sales in this period.'}</p>}
      </section>
      <section>
        <h2>Top products</h2>
        {top.data?.length ? (
          <table>
            <thead><tr><th>Product</th><th>Units</th><th>Revenue</th></tr></thead>
            <tbody>{top.data.map((r) => (
              <tr key={r.id}><td>{r.name}</td><td>{r.quantity}</td><td>{money(r.revenue)}</td></tr>
            ))}</tbody>
          </table>
        ) : <p>{top.isLoading ? 'Loading...' : 'No sales in this period.'}</p>}
      </section>
      <section>
        <h2>Promocodes</h2>
        {promocodes.data?.length ? (
          <table>
            <thead><tr><th>Code</th><th>Paid orders</th><th>Discounts</th><th>Revenue</th></tr></thead>
            <tbody>{promocodes.data.map((r) => (
              <tr key={r.code}><td>{r.code}</td><td>{r.uses}</td><td>{money(r.discounts)}</td><td>{money(r.revenue)}</td></tr>
            ))}</tbody>
          </table>
        ) : <p>{promocodes.isLoading ? 'Loading...' : 'No promocodes.'}</p>}
      </section>
    </div>
  );
}
