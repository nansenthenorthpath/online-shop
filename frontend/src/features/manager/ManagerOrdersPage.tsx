import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, query } from '../../shared/api';
import { date, money, moneyInput, parseMoney } from '../../shared/format';
import { ErrorMessage, Pager } from '../../shared/ui';
import { ORDER_STATUSES, type Order, type Page } from '../../shared/types';

export function ManagerOrdersPage() {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const orders = useQuery({
    queryKey: ['manager-orders', search],
    queryFn: () => api<Page<Order>>(`/manager/orders?${search}`),
  });
  const amount = (key: string) => (params.get(key) ? moneyInput(Number(params.get(key))) : '');
  const [form, setForm] = useState({
    status: params.get('status') ?? '',
    email: params.get('email') ?? '',
    promocode: params.get('promocode') ?? '',
    from: params.get('from')?.slice(0, 10) ?? '',
    to: params.get('to')?.slice(0, 10) ?? '',
    minTotal: amount('minTotal'),
    maxTotal: amount('maxTotal'),
  });
  const [error, setError] = useState<unknown>(null);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });

  function apply(event: React.FormEvent) {
    event.preventDefault();
    try {
      const text = query({
        status: form.status,
        email: form.email,
        promocode: form.promocode,
        from: form.from && new Date(`${form.from}T00:00:00`).toISOString(),
        to: form.to && new Date(`${form.to}T23:59:59.999`).toISOString(),
        minTotal: form.minTotal && parseMoney(form.minTotal),
        maxTotal: form.maxTotal && parseMoney(form.maxTotal),
      });
      setError(null);
      setParams(new URLSearchParams(text));
    } catch (e) {
      setError(e);
    }
  }

  return (
    <div className="column">
      <h1>Orders</h1>
      <form className="form" onSubmit={apply}>
        <label>Status
          <select value={form.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">All</option>
            {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label>Email (exact)<input value={form.email} onChange={(e) => set({ email: e.target.value })} /></label>
        <label>Promocode<input value={form.promocode} onChange={(e) => set({ promocode: e.target.value })} /></label>
        <label>Date from<input type="date" value={form.from} onChange={(e) => set({ from: e.target.value })} /></label>
        <label>Date to<input type="date" value={form.to} onChange={(e) => set({ to: e.target.value })} /></label>
        <label>Total from, UAH<input value={form.minTotal} onChange={(e) => set({ minTotal: e.target.value })} /></label>
        <label>Total to, UAH<input value={form.maxTotal} onChange={(e) => set({ maxTotal: e.target.value })} /></label>
        <div className="row">
          <button className="prominent">Apply filters</button>
          <button type="button" onClick={() => { setParams({}); setForm({ status: '', email: '', promocode: '', from: '', to: '', minTotal: '', maxTotal: '' }); }}>Reset</button>
        </div>
      </form>
      <ErrorMessage error={error ?? orders.error} />
      {orders.isLoading && <p>Loading...</p>}
      {orders.data?.items.length === 0 && <p>No orders found.</p>}
      {orders.data && orders.data.items.length > 0 && (
        <>
          <table>
            <thead><tr><th>Order</th><th>Date</th><th>Email</th><th>Status</th><th>Total</th><th>Refunded</th></tr></thead>
            <tbody>
              {orders.data.items.map((o) => (
                <tr key={o.id}>
                  <td><Link to={`/manager/orders/${o.id}`}>#{o.number}</Link></td>
                  <td>{date(o.createdAt)}</td>
                  <td>{o.email}</td>
                  <td><span className="badge" data-status={o.status}>{o.status}</span></td>
                  <td>{money(o.total)}</td>
                  <td>{money(o.refundedAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager {...orders.data} onChange={(page) => {
            const next = new URLSearchParams(params);
            next.set('page', String(page));
            setParams(next);
          }} />
        </>
      )}
    </div>
  );
}
