# What the tests expect

The tests were written before the backend, so these names are proposals. If you choose different ones, change `api.ts` (HTTP) or `db.ts` (SQL); the specs stay as they are.

All amounts are integers in kopecks. `ADMIN` can do everything `MANAGER` can.

## Endpoints

| Method and path | Who | Success | Body / response |
| --- | --- | --- | --- |
| `POST /auth/register` | anyone | 201 | `{ email, password }` |
| `POST /auth/login` | anyone | 2xx | `{ email, password }` -> `{ accessToken }` |
| `GET /products` | anyone | 200 | `{ items: [{ id, ... }] }`; query: `search`, `category`, `attributes[...]`, `minPrice`, `page`, `sort` (whitelisted) |
| `GET /products/:id` | anyone | 200 | |
| `POST /admin/products` | ADMIN | 2xx | `{ name, description, category, variants: [{ sku, price, stock, attributes }] }` -> `{ variants: [{ id }] }` |
| `POST /admin/promocodes` | ADMIN | 2xx | `{ code, type, value, minOrderAmount, startsAt, endsAt, totalLimit, perCustomerLimit }` |
| `GET /admin/payment-log` | ADMIN | 200 | query: `type` |
| `GET /admin/reports/sales` | ADMIN | 200 | query: `from` (must work without it) |
| `POST /carts` | anyone | 2xx | `{}` -> `{ id }` |
| `POST /carts/:id/items` | anyone | 2xx | `{ variantId, quantity }` |
| `POST /carts/:id/promocode` | anyone | 2xx | `{ code }` |
| `POST /orders` | anyone | 201 | `{ cartId, email, deliveryMethod, address: { city, street } }`, header `Idempotency-Key` -> `{ id, accessToken }` |
| `POST /orders/:id/payments` | buyer (`?token=` from the order, or its user) | 2xx | header `Idempotency-Key` -> `{ providerId }`; 404 for anyone else |
| `POST /webhooks/payments` | provider | 2xx | `{ id, type, paymentId, occurredAt }`, header `x-signature` = hex HMAC-SHA256 of the raw body |
| `GET /manager/orders` | MANAGER | 200 | query: `email`, `promocode`, `status`, `from` |
| `POST /manager/orders/:id/refunds` | MANAGER | 201 | `{ amount, reason }`, header `Idempotency-Key` |

## Errors

| Case | Status | `code` |
| --- | --- | --- |
| Invalid input | 400 | any |
| Bad or missing JWT, bad webhook signature | 401 | any |
| Wrong role | 403 | any |
| Not enough stock | 409 | `OUT_OF_STOCK` |
| Promocode usage limit | 409 | `PROMOCODE_LIMIT_REACHED` |
| Refunds would exceed the paid amount | 409 | `REFUND_EXCEEDS_PAID` |

## Database names

Prisma defaults to `User` and `expiresAt`, so map these with `@@map` and `@map`.

| Table | Columns used by the tests |
| --- | --- |
| `users` | `email`, `role` |
| `variants` | `id`, `stock` |
| `orders` | `id`, `number`, `status`, `total`, `discount`, `delivery_cost`, `expires_at`, `refunded_amount` |
| `payments` | `order_id`, `status`, `is_duplicate`; only one row per order may be `PENDING` or `SUCCEEDED` unless it is a duplicate |
| `order_items` | `order_id`, `price`, `quantity`, `discount` (discount of the whole line) |
| `refunds` | `order_id`, `amount`, `status` (`FAILED` is excluded from sums) |
| `webhook_events` | append-only log: one row per received webhook, including duplicates and rejected ones |
| `processed_webhook_events` | deduplication: insert `event_id` only after the signature check, in the same transaction as the state change |
| `promocode_usages` | per-customer counter: `used_count <= max_uses` is enforced by the database |

## Money invariants

- A refund of the order increments `orders.refunded_amount` atomically; the database rejects a sum above `total`.
- A second successful payment for an already paid order is stored with `is_duplicate = true` and refunded automatically. That refund has `payment_id` set and does not count towards `refunded_amount`.

## Injection tokens to provide in `AppModule`

- `PAYMENT_GATEWAY` from `src/infra/payments/payment-gateway.ts`
- `MAILER` from `src/infra/mail/mailer.ts`
- `JOBS` from `src/infra/jobs/jobs.ts`: `expireOrders`, `reconcilePayments`, `drain`

## Running e2e

Create a database named `shop_test`, apply the migrations to it, then `pnpm test:e2e`. Override the URL with `TEST_DATABASE_URL`; the name must end in `_test`, because the tests truncate every table.
