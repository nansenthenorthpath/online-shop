import { date, money } from '../../shared/format';
import type { Order } from '../../shared/types';
import { Badge, StatusBadge } from '../../ui';

const methodLabel: Record<string, string> = { COURIER: 'Courier', POST: 'Post office', PICKUP: 'Pickup' };

export function OrderDetails({ order }: { order: Order }) {
  return (
    <div className="split">
      <div className="stack">
        <section className="card" aria-labelledby="items-title">
          <div className="card-header"><h2 id="items-title">Items</h2></div>
          <ul className="divided items-list">
            {order.items.map((item) => {
              const sum = item.price * item.quantity - item.discount;
              return (
                <li key={item.id} className="order-line">
                  <div className="grow">
                    <div className="cell-title">{item.variant.product.name}</div>
                    <div className="cell-sub">{item.variant.sku} · {item.quantity} × {money(item.price)}{item.discount > 0 && ` · discount ${money(item.discount)}`}</div>
                  </div>
                  <span className="price">{money(sum)}</span>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card card-pad stack" aria-labelledby="history-title">
          <h2 id="history-title">Status history</h2>
          {order.events.length === 0 ? <p className="muted">No events yet.</p> : (
            <ol className="timeline">
              {order.events.map((e, i) => (
                <li key={i}>
                  <div><div className="strong">{statusText(e.status)}</div><div className="cell-sub">{date(e.createdAt)}</div></div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <div className="stack">
        <section className="card card-pad stack" aria-labelledby="total-title">
          <h2 id="total-title">Summary</h2>
          <dl className="kv">
            <dt>Status</dt><dd><StatusBadge status={order.status} /></dd>
            <dt>Items</dt><dd>{money(order.items.reduce((sum, i) => sum + i.price * i.quantity, 0))}</dd>
            {order.discount > 0 && (<><dt>Discount</dt><dd>−{money(order.discount)}</dd></>)}
            <dt>Delivery</dt><dd>{order.deliveryCost === 0 ? 'Free' : money(order.deliveryCost)}</dd>
          </dl>
          <dl className="kv kv-total">
            <dt className="strong">Total</dt><dd className="total">{money(order.total)}</dd>
            {order.refundedAmount > 0 && (<><dt>Refunded</dt><dd>{money(order.refundedAmount)}</dd></>)}
          </dl>
        </section>

        <section className="card card-pad stack" aria-labelledby="delivery-info-title">
          <h2 id="delivery-info-title">Delivery</h2>
          <dl className="kv">
            <dt>Buyer</dt><dd>{order.email}</dd>
            <dt>Method</dt><dd>{methodLabel[order.deliveryMethod] ?? order.deliveryMethod}</dd>
            <dt>Address</dt><dd>{order.address.city}, {order.address.street}</dd>
            <dt>Created</dt><dd>{date(order.createdAt)}</dd>
            {order.paidAt && (<><dt>Paid</dt><dd>{date(order.paidAt)}</dd></>)}
          </dl>
        </section>

        <section className="card card-pad stack" aria-labelledby="payments-title">
          <h2 id="payments-title">Payments</h2>
          {order.payments.length === 0 ? <p className="muted">No payments yet.</p> : (
            <ul className="divided">
              {order.payments.map((p, i) => (
                <li key={i} className="order-line"><div><div className="price">{money(p.amount)}</div><div className="cell-sub">{date(p.createdAt)}</div></div><StatusBadge status={p.status} /></li>
              ))}
            </ul>
          )}
        </section>

        <section className="card card-pad stack" aria-labelledby="refunds-title">
          <h2 id="refunds-title">Refunds</h2>
          {order.refunds.length === 0 ? <p className="muted">No refunds.</p> : (
            <ul className="divided">
              {order.refunds.map((r, i) => (
                <li key={i} className="order-line">
                  <div className="grow"><div className="price">{money(r.amount)}</div><div className="cell-sub">{date(r.createdAt)} · {r.reason}</div></div>
                  <Badge tone={r.status === 'SUCCEEDED' ? 'success' : r.status === 'FAILED' ? 'danger' : 'warning'}>{statusText(r.status)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export function statusText(status: string) {
  return status.charAt(0) + status.slice(1).toLowerCase().replaceAll('_', ' ');
}

