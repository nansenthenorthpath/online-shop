import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import { z } from 'zod';
import { api, query } from '../../shared/api';
import { date, money, moneyInput } from '../../shared/format';
import { optionalMoney } from '../../shared/form';
import { ORDER_STATUSES, type OrderPage } from '../../shared/types';
import { Button, Drawer, EmptyState, ErrorState, Icon, LoadingBlock, PageHeader, Pager, StatusBadge, TextField, statusLabel } from '../../ui';

const schema = z.object({
  email: z.string(),
  promocode: z.string(),
  from: z.string(),
  to: z.string(),
  minTotal: optionalMoney,
  maxTotal: optionalMoney,
});

const KEYS = ['email', 'promocode', 'from', 'to', 'minTotal', 'maxTotal'] as const;

function Filters({ onDone }: { onDone: () => void }) {
  const [params, setParams] = useSearchParams();
  const amount = (key: string) => (params.get(key) ? moneyInput(Number(params.get(key))) : '');
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      email: params.get('email') ?? '',
      promocode: params.get('promocode') ?? '',
      from: params.get('from')?.slice(0, 10) ?? '',
      to: params.get('to')?.slice(0, 10) ?? '',
      minTotal: amount('minTotal'),
      maxTotal: amount('maxTotal'),
    },
  });
  const { errors } = form.formState;

  function apply(values: z.output<typeof schema>) {
    const text = query({
      ...values,
      status: params.get('status'),
      from: values.from && new Date(`${values.from}T00:00:00`).toISOString(),
      to: values.to && new Date(`${values.to}T23:59:59.999`).toISOString(),
      minTotal: values.minTotal ?? '',
      maxTotal: values.maxTotal ?? '',
    });
    setParams(new URLSearchParams(text));
    onDone();
  }

  return (
    <form className="stack" noValidate onSubmit={form.handleSubmit(apply)}>
      <TextField label="Email" optional hint="Exact match" type="email" {...form.register('email')} />
      <TextField label="Promocode" optional {...form.register('promocode')} />
      <div className="form-grid">
        <TextField label="Date from" optional type="date" {...form.register('from')} />
        <TextField label="Date to" optional type="date" {...form.register('to')} />
        <TextField label="Total from, UAH" optional inputMode="decimal" error={errors.minTotal} {...form.register('minTotal')} />
        <TextField label="Total to, UAH" optional inputMode="decimal" error={errors.maxTotal} {...form.register('maxTotal')} />
      </div>
      <div className="cluster">
        <Button type="submit" variant="primary">Apply filters</Button>
        <Button
          variant="plain"
          onClick={() => {
            const next = new URLSearchParams();
            if (params.get('status')) next.set('status', params.get('status')!);
            setParams(next);
            form.reset({ email: '', promocode: '', from: '', to: '', minTotal: '', maxTotal: '' });
            onDone();
          }}
        >
          Reset
        </Button>
      </div>
    </form>
  );
}

export function ManagerOrdersPage() {
  const [params, setParams] = useSearchParams();
  const [drawer, setDrawer] = useState(false);
  const search = params.toString();
  const orders = useQuery({
    queryKey: ['manager-orders', search],
    queryFn: () => api<OrderPage>(`/manager/orders?${search}`),
    placeholderData: (previous) => previous,
  });
  const status = params.get('status') ?? '';
  const filterCount = KEYS.filter((key) => params.get(key)).length;

  function setStatus(value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set('status', value);
    else next.delete('status');
    next.delete('page');
    setParams(next);
  }

  return (
    <div className="stack">
      <PageHeader
        title="Orders"
        subtitle={orders.data ? `${orders.data.total} order${orders.data.total === 1 ? '' : 's'}` : undefined}
        actions={<Button icon="filter" onClick={() => setDrawer(true)}>Filters{filterCount > 0 && <span className="counter">{filterCount}</span>}</Button>}
      />

      <div className="chip-row" role="group" aria-label="Filter by status">
        <button className="chip" aria-pressed={status === ''} onClick={() => setStatus('')}>All</button>
        {ORDER_STATUSES.map((s) => (
          <button key={s} className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>{statusLabel(s)}</button>
        ))}
      </div>

      {filterCount > 0 && (
        <div className="chip-row wrap" role="group" aria-label="Active filters">
          {KEYS.filter((key) => params.get(key)).map((key) => (
            <button
              key={key}
              className="chip chip-active"
              aria-label={`Remove filter ${key}`}
              onClick={() => { const next = new URLSearchParams(params); next.delete(key); next.delete('page'); setParams(next); }}
            >
              {key.replace(/([A-Z])/g, ' $1').toLowerCase()}: {key.endsWith('Total') ? money(Number(params.get(key))) : key === 'from' || key === 'to' ? params.get(key)!.slice(0, 10) : params.get(key)}
              <Icon name="x" />
            </button>
          ))}
        </div>
      )}

      {orders.isLoading && <LoadingBlock label="Loading orders" rows={5} />}
      {orders.error && !orders.data && <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />}
      {orders.data?.items.length === 0 && <div className="card"><EmptyState icon="list" title="No orders found" /></div>}
      {orders.data && orders.data.items.length > 0 && (
        <>
          <div className="card order-table">
            <div className="table-wrap">
              <table className="table table-hover">
                <thead><tr><th>Order</th><th>Date</th><th>Buyer</th><th>Status</th><th className="num">Total</th><th className="num hide-md">Refunded</th></tr></thead>
                <tbody>
                  {orders.data.items.map((o) => (
                    <tr key={o.id}>
                      <td><Link className="strong" to={`/manager/orders/${o.id}`}>#{o.number}</Link></td>
                      <td>{date(o.createdAt)}</td>
                      <td>{o.email}</td>
                      <td><StatusBadge status={o.status} /></td>
                      <td className="num">{money(o.total)}</td>
                      <td className="num hide-md">{o.refundedAmount > 0 ? money(o.refundedAmount) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <ul className="card divided order-cards" aria-label="Orders">
            {orders.data.items.map((o) => (
              <li key={o.id}>
                <Link className="order-line order-link" to={`/manager/orders/${o.id}`}>
                  <span className="grow"><span className="cell-title">Order #{o.number}</span><span className="cell-sub" style={{ display: 'block' }}>{o.email}</span><span className="cell-sub" style={{ display: 'block' }}>{date(o.createdAt)}</span></span>
                  <span className="stack-sm" style={{ alignItems: 'flex-end' }}><span className="price">{money(o.total)}</span><StatusBadge status={o.status} /></span>
                </Link>
              </li>
            ))}
          </ul>
          <Pager {...orders.data} onChange={(page) => {
            const next = new URLSearchParams(params);
            next.set('page', String(page));
            setParams(next);
          }} />
        </>
      )}

      <Drawer open={drawer} onClose={() => setDrawer(false)} title="Filter orders">
        <Filters key={search} onDone={() => setDrawer(false)} />
      </Drawer>
    </div>
  );
}
