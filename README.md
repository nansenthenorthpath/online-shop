# Online shop with a payment service

NestJS backend for an online shop: catalog, cart, checkout with stock reservation, payments through an unreliable external provider, refunds, emails and admin reports.

## Run everything

```bash
docker compose up --build
```

This starts PostgreSQL, Redis, Mailpit, the mock payment service and the backend. Before the backend starts, a one-off `setup` container applies the migrations and seeds the database (skipped if it already has data). To run that step on its own: `docker compose run --rm setup`.

| What | Where |
| --- | --- |
| API | http://localhost:3000 |
| Swagger | http://localhost:3000/docs |
| Emails (Mailpit) | http://localhost:8025 |
| Mock payment service | http://localhost:4000 |

Every host port can be changed: `API_PORT`, `POSTGRES_PORT`, `REDIS_PORT`, `SMTP_PORT`, `MAILPIT_PORT`, `MOCK_PORT`.

`docker-compose.yml` contains local-only default values for `JWT_SECRET` and `PAYMENT_WEBHOOK_SECRET` so that the command above works without any setup. They are not secrets; set both variables yourself anywhere that is not your machine.

## UI

A React UI for every feature of the API, styled after Apple's Human Interface Guidelines: Liquid Glass for navigation, standard materials for content, light and dark mode. With the backend running on port 3000:

```bash
cd frontend
pnpm install
pnpm dev
```

Open http://localhost:5173. For a backend on another port: `API_URL=http://localhost:3001 pnpm dev`.

## Test logins

Created by the seed, password `password123`:

| Role | Email |
| --- | --- |
| ADMIN | `admin@shop.local` |
| MANAGER | `manager@shop.local` |
| CUSTOMER | `customer@shop.local` |

## Development

Requires Node 22 and pnpm 12.

```bash
docker compose up -d postgres redis mailpit
cd backend
cp .env.example .env
pnpm install
pnpm db:setup
pnpm start:dev
```

With the backend on the host, run the mock on the host too, in another terminal: `WEBHOOK_SECRET=<your PAYMENT_WEBHOOK_SECRET> node payment-mock/server.mjs`.

The application refuses to start if a required variable from `backend/.env.example` is missing.

## Tests

```bash
cd backend
pnpm test
```

E2E tests use a real PostgreSQL database named `shop_test`:

```bash
docker compose exec postgres createdb -U owner shop_test
```

```bash
cd backend
DATABASE_URL=postgresql://owner:owner@localhost:5432/shop_test pnpm db:migrate
pnpm test:e2e
```

## Making the payment service unreliable

Set these variables for `docker compose up` (shell or a root `.env`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `WEBHOOK_MIN_DELAY_MS` / `WEBHOOK_MAX_DELAY_MS` | 1000 / 30000 | delivery delay range; a random delay also reorders webhooks |
| `WEBHOOK_DUPLICATE_RATE` | 0.2 | probability of each extra copy, up to 4 copies |
| `WEBHOOK_LOST_RATE` | 0.1 | share of webhooks that are never sent |
| `API_ERROR_RATE` | 0.1 | share of API calls answered with 500, after the work was done |
| `API_SLOW_RATE` / `API_SLOW_MS` | 0.05 / 8000 | share of slow API calls and their delay (the shop times out at 5 s) |
| `REFUND_FAIL_RATE` | 0 | share of refunds reported as `refund.failed` |

## Database schema

```mermaid
erDiagram
  users ||--o{ addresses : has
  users ||--o| carts : has
  users |o--o{ orders : places
  categories ||--o{ products : contains
  products ||--o{ variants : has
  carts ||--o{ cart_items : has
  variants ||--o{ cart_items : in
  promocodes |o--o{ orders : "used by"
  promocodes ||--o{ promocode_usages : counts
  promocodes ||--o{ promocode_categories : limited_to
  categories ||--o{ promocode_categories : allows
  orders ||--o{ order_items : has
  variants ||--o{ order_items : sold_as
  orders ||--o{ order_events : history
  orders ||--o{ payments : has
  orders ||--o{ refunds : has
  payments |o--o{ refunds : "auto refund"
  refunds ||--o{ refund_items : has
  order_items ||--o{ refund_items : returned_as
```

Plus `outbox_messages`, `processed_webhook_events`, `webhook_events` and `payment_request_logs`. Money is stored as integer kopecks.

## How it works and why

**Overselling is impossible.** Checkout reserves stock with a conditional update, `UPDATE variants SET stock = stock - q WHERE id = $1 AND stock >= q`, inside the transaction that creates the order. The check and the write are one statement, so two buyers cannot both see the last unit. `CHECK (stock >= 0)` backs it up in the database. Variants are locked in id order to avoid deadlocks, and each process runs at most 5 checkout transactions at a time so a sale does not exhaust the connection pool. Promocode limits use the same conditional update. An admin can change the stock of a variant only together with the value the change is based on (`expectedStock`), so a form opened before a sale cannot overwrite it. The per-customer promocode limit is counted by account for signed-in buyers and by email for guests.

**Retries do not duplicate anything.** Orders have a unique idempotency key. An order can have one active payment, enforced by a partial unique index. Calls to the provider carry the local payment or refund id as their idempotency key, so a call that succeeded but timed out is safe to repeat.

**Webhooks.** Every request is logged, then the HMAC of the raw body is verified. The event id is inserted into `processed_webhook_events` in the same transaction as the state change, so a duplicate finds the row and does nothing. `SUCCEEDED` is terminal, so a late `payment.failed` changes nothing. Lost webhooks are recovered by a job that polls pending payments every minute.

**Refunds.** The order row is locked, the limit is checked and the refund is recorded together with an outbox message in one transaction. A worker calls the provider afterwards and retries with backoff until it succeeds. If the provider is down, the refund is delayed, not lost. If the provider reports `refund.failed`, the amount becomes refundable again and a fully refunded order returns to its previous status. Units already returned to stock are not returned again by a later refund or a cancellation.

**Emails.** A state change and the message about it are written in one transaction (transactional outbox) under a unique key, and sent by a worker. If SMTP is down or hangs, the message waits and the messages behind it are still processed.

**Reservations.** A job checks every 30 seconds for unpaid orders past their deadline and releases their stock and promocode usage. A payment that arrives later reserves again, or is refunded in full if the items are gone.

## Performance

Reports on the seed data (100,000 orders, seeded in about 7 s), median of 5 runs on a MacBook:

| Report | Last 30 days | Last year |
| --- | --- | --- |
| Sales by day | 4 ms | 27 ms |
| Conversion | 2 ms | 17 ms |
| Top products | 17 ms | 111 ms |
| Promocodes | 2 ms | 13 ms |

## Not done

- The frontend test for the payment waiting page. The frontend is not part of `docker compose up`, and its API types are written by hand instead of being generated.
- Links in emails open the order as JSON from the API, not in the UI.
- The API does not report how many units of an order item were already refunded, so the refund form cannot cap the quantity itself and relies on the server rejecting the excess.
- The optional bonuses (k6 load test, waitlist, PDF invoice, price history, realtime stock).
- An email can be sent twice if the process dies after SMTP accepted it and before the outbox row is marked done.
- The mock payment service keeps its state in memory and forgets payments on restart.
- Orders with a total of 0 are not special-cased and still go through the payment service.
- A `refund.failed` webhook for the refund of a cancelled order, or for an automatic refund of a late or duplicate payment, is recorded but there is no way to retry that refund from the API.
- A guest can get past the per-customer promocode limit by checking out with a different email.
- In the top products report only refunds of specific items reduce the number of units sold; a partial refund by amount reduces revenue only.
