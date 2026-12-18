# Stage 3: background jobs and reliability

## Inspected
Outbox claim/deliver/fail paths, delivery policy, scheduler, reconcile and expiry jobs, log and dedupe tables. Already in place from earlier today and re-checked by the suites:
- **Outbox delivery:** lease claim in one autocommit statement, the network call outside transactions, a fenced result write.
- **Failures:** retryable and permanent failures are told apart, with a FAILED dead letter.
- **Mail:** `refundId` in the mail payload and a deterministic Message-ID. Delivery is at-least-once: a mail whose first send succeeded after a timeout may be sent again once its lease expires.
- **Payment reconcile:** claimed batches with bounded parallelism, timeouts per call, no overlap.
- **Config:** `JOBS_ENABLED` and all other variables are validated at startup.

## Changed

| Item | Change |
| --- | --- |
| Jitter | `backoffSeconds` uses equal jitter (between half and all of the exponential delay, capped at 1 h), so messages that failed together retry at different times |
| Retry window | `MAX_ATTEMPTS` 34 -> 58 so that even the shortest jittered delays keep retrying for more than 24 h |
| Retention | `JobsService.cleanup` runs every 6 h. It deletes, in batches of 5000 (at most 20 rounds per table per run): webhook and payment logs older than 90 days, processed webhook ids older than 30 days (the provider retries for 24 h), and DONE outbox rows older than 30 days. FAILED and PENDING outbox rows are kept. |
| Indexes | migration `20261218150000_retention_indexes` (additive) indexes `processed_webhook_events.processed_at` and `payment_request_logs.created_at` |

## Tests
- **Before the fixes:** `delivery-policy.spec.ts` failed 2 of 4 (no jitter) and `test/26` failed 2 of 2 (no cleanup).
- **New test that passed on the existing code:** in `test/18`, three workers draining eight messages at once send each email exactly once. This proves the lease claim, so the claim needed no change.
- **Full run:** 94 unit and 282 e2e passed, lint clean, migration diff empty.

## Remaining risks
- SMTP delivery is at-least-once, as above.
- Retention periods are constants in code, not configuration.

## Next stage
Stage 4: architecture (not started).

## Status
Work stopped after Stage 3 at the user's request. Stage 4 has not started. A characterization test for the conflict codes (`test/27`) is in place for it.
