# Stage 1: project audit

Date: 2026-12-18. Commit audited: `09dd5e9` on `main` (2 commits ahead of `origin/main`). Read-only: no source file was changed in this stage.

Two earlier passes today already fixed most items the overhaul brief lists, each with a test that failed first (see "Already fixed" below and `docs/security/`). This report re-checks those and lists what is still open.

## 1. Architecture map

```
browser ── nginx (frontend container: SPA + CSP/headers, /api proxy, overwrites X-Forwarded-For)
              │
              ▼
NestJS API (backend) ── PostgreSQL 17 (Prisma 6, raw SQL for hot paths, CHECKs, partial unique indexes, 1 trigger)
   │   │                ▲
   │   └── Redis ───────┼── BullMQ scheduler (JOBS_ENABLED) + rate-limit counters
   │                    │
   └── jobs: outbox relay (5 s), expire orders (30 s), reconcile payments (60 s)
              ├── SMTP (nodemailer 10 → Mailpit locally)
              └── payment provider (HTTP, mock in payment-mock/) ── signed webhooks → POST /webhooks/payments
```

| Area | Where | Notes |
| --- | --- | --- |
| Config | `src/config/env.validation.ts` | class-validator, startup fails on missing/invalid vars; production refuses dev secrets |
| Auth | `modules/auth`, `shared/auth` | bcrypt 12, HS256 JWT 1 day, role re-read per request, `OptionalJwtAuthGuard` for guest flows |
| Catalog | `modules/catalog` | public list/search, admin CRUD, optimistic stock edits (`expectedStock`) |
| Cart | `modules/cart` | guest carts by UUID, user carts by owner, price snapshot |
| Checkout | `modules/orders/checkout.service.ts` | one transaction: `takeStock` (ordered conditional UPDATE), promocode consume, totals, outbox mail; semaphore 5; Idempotency-Key |
| Order state | `modules/orders/order-state.ts`, `orders.service.ts`, `payments.service.ts`, `jobs.service.ts`, `refunds.service.ts` | `lockOrder` (`FOR UPDATE`) before every transition |
| Inventory | `takeStock`/`reserveStock`/`releaseStock` in `order-state.ts` | free functions used by orders, payments, refunds, jobs |
| Promocodes | `modules/promocodes` (`promocode-usage.ts` for counters) | global and per-customer limits by conditional UPDATE/UPSERT |
| Payments | `modules/payments` | buyer access check, one active payment per order (partial unique index), provider idempotency key = payment id |
| Webhooks | `webhooks.service.ts` | HMAC over raw body, `timingSafeEqual`, dedupe by event id, out-of-order safe (`failed` after `succeeded` ignored) |
| Refunds | `modules/refunds` | `REFUND_EXCEEDS_PAID` under lock, per-item limits, idempotency key per order, `markFailed` shared by webhook and dead letter |
| Outbox | `infra/outbox`, `jobs.service.ts` | lease claim, network call outside transactions, fenced result write, 34 attempts, FAILED dead letter |
| Rate limits | `infra/rate-limit` | Redis counters, works across instances, fail-open if Redis is down |
| Reports | `modules/reports` | raw SQL aggregates |
| Frontend | `frontend/src` | React 19, TanStack Query, zod forms, UI kit, **in-browser demo API (`src/demo`)** |
| API types | `pnpm gen:api` → `frontend/src/shared/api.gen.ts` | in sync with the backend (verified) |

## 2. Already fixed today and verified

| Brief item | Status | Evidence |
| --- | --- | --- |
| Payment start without ownership check (BOLA) | fixed | `test/17` |
| Outbox network calls inside transactions, no max attempts, no dead letter, 4xx retried forever | fixed | `test/18` (10), `delivery-policy.ts` |
| Reconcile sequential and overlapping | fixed (claimed batches, 8 parallel, tiered polling) | `test/19` |
| One failing order blocked order expiry | fixed | `test/19` |
| REFUNDED mail used the wrong refund's reason | fixed (`refundId` in payload) | `smtp-mailer.spec.ts` |
| `per_customer_limit` frozen at first use | fixed (migration drops `max_uses`) | `test/20` |
| `id::text` comparison | fixed | code read |
| `JOBS_ENABLED` not validated | fixed | `env.validation.spec.ts` |
| Promocode report counted refunded and cancelled revenue | fixed | `test/21` |
| Sample `POST /`, AppController/AppService | removed, `api.gen.ts` regenerated | `tsc`, gen:api diff |
| Tx type in 5 files, 3 ways to count refunded units, duplicated stock reservation and webhook dedupe | consolidated | full e2e |
| NUL bytes and int overflow answered 500 | fixed (400) | `test/22` |
| No rate limiting, login enumeration, unsigned webhook bodies stored, no security headers, vulnerable nodemailer/semver, public Swagger, root container | fixed | `test/23`, `docs/security/02-acceptance.md` |

Last full run: backend 88 unit, 270 e2e passing; lint and `tsc` clean; `pnpm audit --prod` clean for both apps.

## 3. Open findings

No CRITICAL finding was found: there is no unauthenticated path to money, other customers' data or staff functions in the current code.

### HIGH

**H1. A failed system refund strands the customer's money.**
- **Files:** `modules/refunds/refunds.service.ts` (`create`, `markFailed`), `modules/orders/order-state.ts` (`cancelOrder`), `modules/payments/payments.service.ts` (`refundInFull`).
- **Root cause:** cancelling a paid order and the auto-refund of a duplicate or late payment create refunds the system owns. If the provider rejects one (permanent 4xx or 34 failed attempts), `markFailed` marks it FAILED. Nothing can create it again: `create` only accepts PAID, SHIPPED and DELIVERED orders, and payment-linked refunds are not counted in `refunded_amount`.
- **Impact:** the customer paid, the order is CANCELLED (or the payment is a duplicate), and no path in the app returns the money. Staff see a FAILED refund and cannot act on it.
- **Fix:** add `POST /manager/orders/:id/refunds/:refundId/retry`. It creates a new PENDING refund for the same amount, links it to the same payment, uses idempotency key `retry:<failedId>`, and is allowed whatever the order status. It refuses retries while the previous retry is still pending or succeeded. Show failed refunds with a Retry action in the manager UI. No schema change.

**H2. The production web image runs the demo, not the shop.**
- **Files:** `frontend/src/demo/index.ts` (`isDemo = VITE_DEMO !== 'false'`), `frontend/Dockerfile` (`pnpm build` without `VITE_DEMO`), `frontend/src/app/main.tsx`.
- **Root cause:** the demo is opt-out. A plain build, including the Docker image on :8080, swaps the API for an in-browser fake.
- **Impact:** in a deployment, customers "buy" in their own browser, and no order, payment or stock change reaches the backend. Demo staff accounts and their password ship in the bundle. This is the most consequential product defect in the repo right now.
- **Fix:** make the demo opt-in (`VITE_DEMO === 'true'`). Keep `pnpm dev` (demo) and `pnpm dev:live` scripts explicit. Build the Docker image with the demo off and check the bundle contains no demo code. This was added by the parallel redesign session; coordinate with it before changing.

### MEDIUM

**M1. Order transitions are not defined in one place, and the database does not enforce them.**
- **Files:** `orders.service.ts` (`changeStatus`), `order-state.ts` (`cancelOrder`), `payments.service.ts` (`markPaid`), `jobs.service.ts` (`expireOrder`), `refunds.service.ts` (`create`, `markFailed`).
- **Root cause:** each path checks its own "from" statuses. No table states the allowed transitions.
- **Impact:** a future change can add an illegal jump, such as REFUNDED to SHIPPED, without any test or constraint noticing.
- **Fix:**
  - an `ORDER_TRANSITIONS` table and one `moveOrder(tx, order, to)` that every path uses;
  - an additive migration with a trigger that rejects transitions not in that table;
  - a unit test over the table.

**M2. JWTs cannot be revoked and carry no issuer or audience.**
- **File:** `shared/auth/access.module.ts`.
- **Impact:** a stolen token works for 24 hours, logout is client-only, and a password change does not end other sessions. The token is not bound to this API, which matters once a second service shares the secret.
- **Fix:**
  - `iss`/`aud` claims, checked on verify;
  - an additive `users.token_version` column carried in the token and compared in the guard;
  - `POST /auth/logout`, which increments the version. The tokens already issued become invalid, so users log in again once.

**M3. Order token in the URL and JWT in localStorage.**
- **Files:** `frontend/src/shared/session.ts`, order mail links.
- **Status:** reduced by CSP and `Referrer-Policy`. Removing it means HttpOnly cookie sessions with CSRF protection and a token exchange for the email link, which changes the API contract.
- **Proposal:** plan this, and do it only on explicit approval.

**M4. Tables that grow without limit.**
- **Tables:** `processed_webhook_events`, `webhook_events`, `payment_request_logs`, and DONE `outbox_messages`.
- **Impact:** storage and index bloat over months, and slower admin log pages.
- **Fix:** a daily retention job that deletes in bounded batches:
  - logs and DONE outbox rows older than 90 days;
  - dedupe ids older than 30 days, which is far beyond the provider's 24-hour retry window.

**M5. The paid amount is never compared with the order total.**
- **Files:** `infra/payments/payment-gateway.ts`, `payments.service.ts` (`apply`).
- **Root cause:** the payment is created with the server-side `order.total`, which is correct. But neither the webhook nor `getPaymentStatus` carries an amount, so a provider-side partial capture would mark the order PAID.
- **Fix:** read the amount from the provider status call where the provider returns it. On a mismatch, keep the order unpaid and log an error. Check what the mock and the real provider return before deciding.

### LOW

| ID | Finding | File | Fix |
| --- | --- | --- | --- |
| L1 | Provider error swallowed: `catch {}` turns any gateway failure into 502 without logging the cause | `payments.service.ts` `start` | log the cause, keep the 502 |
| L2 | Outbox backoff has no jitter; after an outage all retries fire together | `infra/outbox/delivery-policy.ts` | full jitter on the delay |
| L3 | Manual P2002/P2025 mapping in 4 services | auth, payments, catalog, promocodes services | map by constraint name in `database-error.ts`, keep the domain codes (`EMAIL_TAKEN`, `SKU_TAKEN`, `PROMOCODE_EXISTS`, `PAYMENT_IN_PROGRESS`) |
| L4 | No module boundaries: inventory and order-state functions imported from `orders/` by payments, refunds and jobs; no `index.ts`, no lint rule | `modules/*` | `InventoryService`/`inventory` module, `index.ts` per module, ESLint `no-restricted-imports` |
| L5 | No CI: tests, migration drift and generated API freshness are never checked automatically | repo root | GitHub Actions with Postgres/Redis services |
| L6 | No load test for the 1000-buyer scenario of the brief | — | standalone script against the compose stack, result in README |
| L7 | A FAILED refund keeps its restocked units in stock | `refunds.service.ts` | documented choice (goods are back physically); make it explicit in docs and UI |
| L8 | Guest cart merge by known UUID on login | `auth.service.ts` | accepted (no personal data in guest carts) |

## 4. Risk assessment

| Risk | Likelihood | Impact | Finding |
| --- | --- | --- | --- |
| Customer's money stuck after a provider refund failure | low-medium (provider 4xx, account limits) | high (money, support load) | H1 |
| Deploying the demo instead of the shop | high if the image is deployed as is | high (no real orders) | H2 |
| Illegal order transition introduced by a later change | medium | medium | M1 |
| Stolen token used before expiry | low | medium | M2, M3 |
| Database bloat from logs and dedupe tables | certain over time | low-medium | M4 |
| Partial capture accepted as paid | depends on provider | medium | M5 |

## 5. Implementation plan by stage

| Stage | Work |
| --- | --- |
| 2 Critical security and financial integrity | H1 refund retry; M5 amount check (if the provider supports it); M1 transition table + DB trigger; L1 logging |
| 3 Jobs and reliability | L2 jitter; M4 retention job; re-run outbox and reconcile suites; check abandoned-lease recovery under two workers |
| 4 Business logic and architecture | L4 inventory module and boundaries; L3 constraint-based error mapping; regenerate API types |
| 5 Frontend and API security | H2 demo opt-in; M2 issuer/audience + token version + logout; manager UI for refund retry; check 401/429 handling in the UI; M3 only if approved |
| 6 Testing | new tests for each change, plus the missing ones from the brief: replay with a new event id and an old timestamp, concurrent refund retry, two outbox workers on one lease, invalid JWT claims; full regression; L6 load test |
| 7 Final verification | L5 CI pipeline; migration diff on a fresh DB; secret scan; final report |

Migrations planned: additive only (trigger for transitions, `users.token_version`, retention indexes if needed). None is destructive.

## 6. Coordination notes
- The redesign session works in `frontend/` of this same checkout and commits to `main`. H2 and the manager UI change touch its files: agree before editing.
- `main` has 2 unpushed commits (security hardening and reports).
