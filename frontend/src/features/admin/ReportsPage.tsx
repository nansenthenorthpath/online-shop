import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useState } from 'react';
import { api, query } from '../../shared/api';
import { money } from '../../shared/format';
import type { Conversion, PromocodeStats, SalesDay, TopProduct } from '../../shared/types';
import { Button, EmptyState, ErrorMessage, PageHeader, Progress, Skeleton, TextField } from '../../ui';

function useReport<T>(name: string, suffix: string) {
  return useQuery({ queryKey: ['report', name, suffix], queryFn: () => api<T>(`/admin/reports/${name}${suffix}`) });
}

function Stat({ label, value, loading }: { label: string; value: string; loading: boolean }) {
  return (
    <div className="card stat">
      <span className="stat-label">{label}</span>
      {loading ? <Skeleton height="2rem" width="60%" /> : <span className="stat-value">{value}</span>}
    </div>
  );
}

export function ReportsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const suffix = query({
    from: from && new Date(`${from}T00:00:00`).toISOString(),
    to: to && new Date(`${to}T23:59:59.999`).toISOString(),
  });
  const sales = useReport<SalesDay[]>('sales', suffix);
  const conversion = useReport<Conversion>('conversion', suffix);
  const top = useReport<TopProduct[]>('top-products', suffix);
  const promocodes = useReport<PromocodeStats[]>('promocodes', suffix);

  const days = sales.data ?? [];
  const revenue = days.reduce((sum, d) => sum + d.revenue, 0);
  const net = days.reduce((sum, d) => sum + d.netRevenue, 0);
  const paid = days.reduce((sum, d) => sum + d.paidOrders, 0);
  const peak = Math.max(1, ...days.map((d) => d.netRevenue));
  const c = conversion.data;

  return (
    <div className="stack-lg">
      <PageHeader
        title="Reports"
        subtitle={from || to ? undefined : 'Showing the last 30 days.'}
        actions={
          <>
            <TextField label={<span className="visually-hidden">From</span>} aria-label="From" type="date" small value={from} onChange={(e) => setFrom(e.target.value)} />
            <TextField label={<span className="visually-hidden">To</span>} aria-label="To" type="date" small value={to} onChange={(e) => setTo(e.target.value)} />
            {(from || to) && <Button variant="plain" onClick={() => { setFrom(''); setTo(''); }}>Reset</Button>}
          </>
        }
      />
      <ErrorMessage error={sales.error ?? conversion.error ?? top.error ?? promocodes.error} />

      <div className="stat-grid">
        <Stat label="Revenue" value={money(revenue)} loading={sales.isLoading} />
        <Stat label="Net revenue" value={money(net)} loading={sales.isLoading} />
        <Stat label="Paid orders" value={String(paid)} loading={sales.isLoading} />
        <Stat label="Paid share" value={c ? `${(c.paidShare * 100).toFixed(1)}%` : '—'} loading={conversion.isLoading} />
      </div>

      <div className="split">
        <section className="card card-pad stack" aria-labelledby="sales-title">
          <h2 id="sales-title">Net revenue by day</h2>
          {sales.isLoading ? <Skeleton height="11rem" /> : days.length === 0 ? <EmptyState icon="chart" title="No sales in this period" /> : (
            <>
              <ul className="bars" role="img" aria-label={`Net revenue per day, peak ${money(peak)}`}>
                {days.map((d) => (
                  <li key={d.day} title={`${d.day}: ${money(d.netRevenue)}`}>
                    <span style={{ '--h': `${Math.max(1, (d.netRevenue / peak) * 100)}%` } as CSSProperties} />
                  </li>
                ))}
              </ul>
              <div className="cluster-between small muted"><span>{days[0].day}</span><span>{days.at(-1)?.day}</span></div>
            </>
          )}
        </section>

        <section className="card card-pad stack" aria-labelledby="conversion-title">
          <h2 id="conversion-title">Conversion</h2>
          {conversion.isLoading ? <Skeleton height="9rem" /> : !c ? <p className="muted">No data.</p> : (
            <div className="funnel">
              {([['Placed', c.placed, undefined], ['Paid', c.paid, 'success'], ['Expired', c.expired, 'warning'], ['Cancelled', c.cancelled, 'danger']] as const).map(([label, value, tone]) => (
                <div key={label} className="funnel-row">
                  <div><span>{label}</span><span className="num strong">{value}</span></div>
                  <Progress label={label} value={value} max={Math.max(1, c.placed)} tone={tone} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="card" aria-labelledby="daily-title">
        <div className="card-header"><h2 id="daily-title">Sales by day</h2></div>
        {days.length ? (
          <div className="table-wrap items-list">
            <table className="table">
              <thead><tr><th>Day</th><th className="num">Paid orders</th><th className="num">Revenue</th><th className="num">Refunds</th><th className="num">Net revenue</th><th className="num">Average order</th></tr></thead>
              <tbody>{days.map((r) => (
                <tr key={r.day}><td>{r.day}</td><td className="num">{r.paidOrders}</td><td className="num">{money(r.revenue)}</td><td className="num">{money(r.refunds)}</td><td className="num">{money(r.netRevenue)}</td><td className="num">{money(r.averageOrder)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted card-body">{sales.isLoading ? 'Loading…' : 'No sales in this period.'}</p>}
      </section>

      <div className="split">
        <section className="card" aria-labelledby="top-title">
          <div className="card-header"><h2 id="top-title">Top products</h2></div>
          {top.data?.length ? (
            <div className="table-wrap items-list">
              <table className="table">
                <thead><tr><th>Product</th><th className="num">Units</th><th className="num">Revenue</th></tr></thead>
                <tbody>{top.data.map((r) => (
                  <tr key={r.id}><td>{r.name}</td><td className="num">{r.quantity}</td><td className="num">{money(r.revenue)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="muted card-body">{top.isLoading ? 'Loading…' : 'No sales in this period.'}</p>}
        </section>

        <section className="card" aria-labelledby="promo-title">
          <div className="card-header"><h2 id="promo-title">Promocodes</h2></div>
          {promocodes.data?.length ? (
            <div className="table-wrap items-list">
              <table className="table">
                <thead><tr><th>Code</th><th className="num">Paid orders</th><th className="num">Discounts</th><th className="num">Revenue</th></tr></thead>
                <tbody>{promocodes.data.map((r) => (
                  <tr key={r.code}><td>{r.code}</td><td className="num">{r.uses}</td><td className="num">{money(r.discounts)}</td><td className="num">{money(r.revenue)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="muted card-body">{promocodes.isLoading ? 'Loading…' : 'No promocodes used.'}</p>}
        </section>
      </div>
    </div>
  );
}
