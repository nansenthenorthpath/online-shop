import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { FieldError, optionalMoney } from '../../shared/form';
import { Link, useSearchParams } from 'react-router';
import { api, query } from '../../shared/api';
import { date, money, moneyInput } from '../../shared/format';
import { ErrorMessage, Pager } from '../../shared/ui';
import { ORDER_STATUSES, type OrderPage } from '../../shared/types';

const schema = z.object({
  status: z.string(),
  email: z.string(),
  promocode: z.string(),
  from: z.string(),
  to: z.string(),
  minTotal: optionalMoney,
  maxTotal: optionalMoney,
});

const empty = { status: '', email: '', promocode: '', from: '', to: '', minTotal: '', maxTotal: '' };

export function ManagerOrdersPage() {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const orders = useQuery({
    queryKey: ['manager-orders', search],
    queryFn: () => api<OrderPage>(`/manager/orders?${search}`),
  });
  const amount = (key: string) => (params.get(key) ? moneyInput(Number(params.get(key))) : '');
  const form = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      status: params.get('status') ?? '',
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
      from: values.from && new Date(`${values.from}T00:00:00`).toISOString(),
      to: values.to && new Date(`${values.to}T23:59:59.999`).toISOString(),
      minTotal: values.minTotal ?? '',
      maxTotal: values.maxTotal ?? '',
    });
    setParams(new URLSearchParams(text));
  }

  return (
    <div className="column">
      <h1>Orders</h1>
      <form className="form" noValidate onSubmit={form.handleSubmit(apply)}>
        <label>Status
          <select {...form.register('status')}>
            <option value="">All</option>
            {ORDER_STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label>Email (exact)<input {...form.register('email')} /></label>
        <label>Promocode<input {...form.register('promocode')} /></label>
        <label>Date from<input type="date" {...form.register('from')} /></label>
        <label>Date to<input type="date" {...form.register('to')} /></label>
        <label>Total from, UAH<input {...form.register('minTotal')} /><FieldError error={errors.minTotal} /></label>
        <label>Total to, UAH<input {...form.register('maxTotal')} /><FieldError error={errors.maxTotal} /></label>
        <div className="row">
          <button className="prominent">Apply filters</button>
          <button type="button" onClick={() => { setParams({}); form.reset(empty); }}>Reset</button>
        </div>
      </form>
      <ErrorMessage error={orders.error} />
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
