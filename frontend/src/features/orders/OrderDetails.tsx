import { date, money } from '../../shared/format';
import type { Order } from '../../shared/types';

export function OrderDetails({ order }: { order: Order }) {
  return (
    <div className="column">
      <div>
        <div>Status: <span className="badge" data-status={order.status}>{order.status}</span></div>
        <div>Buyer: {order.email}</div>
        <div>Delivery: {order.deliveryMethod}, {order.address.city}, {order.address.street}</div>
        <div>Created: {date(order.createdAt)}</div>
      </div>
      <div>
        <h2>Items</h2>
        <table>
          <thead><tr><th>Item</th><th>Price</th><th>Quantity</th><th>Discount</th><th>Sum</th></tr></thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id}>
                <td>{item.variant.product.name} ({item.variant.sku})</td>
                <td>{money(item.price)}</td>
                <td>{item.quantity}</td>
                <td>{money(item.discount)}</td>
                <td>{money(item.price * item.quantity - item.discount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div>Delivery: {money(order.deliveryCost)}</div>
        <div>Discount: {money(order.discount)}</div>
        <div><b>Total: {money(order.total)}</b></div>
        <div>Refunded: {money(order.refundedAmount)}</div>
      </div>
      <div>
        <h2>Status history</h2>
        <ul>{order.events.map((e, i) => <li key={i}>{date(e.createdAt)}: {e.status}</li>)}</ul>
      </div>
      <div>
        <h2>Payments</h2>
        {order.payments.length === 0 ? <p>No payments yet.</p> : (
          <ul>{order.payments.map((p, i) => <li key={i}>{date(p.createdAt)}: {money(p.amount)}, {p.status}</li>)}</ul>
        )}
      </div>
      <div>
        <h2>Refunds</h2>
        {order.refunds.length === 0 ? <p>No refunds.</p> : (
          <ul>{order.refunds.map((r, i) => <li key={i}>{date(r.createdAt)}: {money(r.amount)}, {r.status}, {r.reason}</li>)}</ul>
        )}
      </div>
    </div>
  );
}
