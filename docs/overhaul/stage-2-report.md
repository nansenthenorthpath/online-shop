# Stage 2: critical security and financial integrity

## Inspected
Refund creation and failure paths (`refunds.service.ts`), cancellation (`order-state.ts`), payment start and webhook application (`payments.service.ts`), every write of `orders.status`, the provider contract (`payment-gateway.ts`) and the mock provider's status endpoint.

The brief's Stage 2 items that were already fixed earlier today were re-checked, not re-done:
- payment ownership and BOLA (`test/17`);
- idempotent payments and one active payment per order (partial unique index, `test/09`);
- signed, deduplicated and out-of-order-safe webhooks (`test/04`);
- refunds capped by the paid amount under a row lock (`test/06`, `test/15`);
- server-side prices and totals (`test/07`, `test/08`).

## Changed

| Finding | Change |
| --- | --- |
| H1 failed system refunds stranded money | `POST /manager/orders/:id/refunds/:refundId/retry` (MANAGER/ADMIN). Creates a new PENDING refund for the same amount and payment. Idempotency key `retry:<failedId>`, so double clicks return the same refund. Works whatever the order status, including CANCELLED. Restores `refunded_amount` and REFUNDED status for counted refunds, refuses with `REFUND_NOT_FAILED` or `REFUND_ALREADY_RETRIED`. Order views now include each refund's `id`. |
| M1 transitions not enforced | `ORDER_TRANSITIONS` table in `modules/orders/order-transitions.ts` and a database trigger (`order_status_transition`) that rejects any other status change with `check_violation` (mapped to 409). A unit test keeps the table and the trigger identical. |
| L1 provider error swallowed | `PaymentsService.start` logs the provider error before answering 502. |
| M5 paid amount not checked | NOT APPLICABLE for now: the provider contract (`getPaymentStatus`, webhooks, mock) carries no amount; the amount is fixed by the server when the payment is created with an idempotency key. Revisit if the provider adds partial captures. |

## Files
- `backend/src/modules/refunds/refunds.service.ts`, `refunds.controller.ts`
- `backend/src/modules/orders/order-transitions.ts` (new), `order-transitions.spec.ts` (new), `orders.service.ts`, `dto/orders.response.ts`
- `backend/src/modules/payments/payments.service.ts`
- `backend/prisma/migrations/20261218140000_order_transitions/migration.sql` (new, additive)
- `backend/test/24-refund-retry.e2e-spec.ts`, `backend/test/25-order-transitions.e2e-spec.ts` (new), `backend/test/kit/db.ts`
- `frontend/src/shared/api.gen.ts` (regenerated: retry endpoint, refund `id`)

## Tests executed
- **Before the fixes:**
  - `test/24` failed 5 of 6: retry returned 404, so the failed refund of a cancelled order could not be recovered.
  - `test/25` failed 2 of 3: a cancelled order could be set back to PAID, and an unpaid order could be set to SHIPPED.
  - The transition unit test failed because no trigger existed.
- **After:**
  - Backend unit: 90 passed.
  - Backend e2e: 279 passed (full run). The payment suites `09`, `17`, `03` and `04` were run again after the logging change: 17 passed.
  - `tsc` and lint clean.
  - `prisma migrate diff` against the migrated test database: empty.

## Remaining risks
- A retried refund carries the amount only, not item lines. The units on the failed refund stay counted as restocked, and the retry shows no item breakdown.
- The duplicate-payment auto-refund retry path (payment-linked refund) is covered by code review only. Its e2e case is planned for Stage 6.
- The manager UI has no Retry button yet. That is planned for Stage 5, together with the redesign session's frontend files.

## Migration and deployment
- `20261218140000_order_transitions` is additive (function and trigger). It applies with `prisma migrate deploy` and has no data rewrite.
- Any manual SQL that sets an illegal status will now fail. That is intended.

## Next stage
Stage 3: background jobs and reliability (outbox jitter, retention of log and dedupe tables, two-worker lease checks).
