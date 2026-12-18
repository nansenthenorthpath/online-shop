# Security acceptance report (Modes 2 and 3)

Date: 2026-12-18. Baseline: [01-audit.md](01-audit.md). All checks ran locally: the e2e suites against the `shop_test` database, probes against the local Docker stack (`localhost` only, seeded test data). No external system was touched.

## 1. Initial posture
Solid core (no injection surface, server-side object access checks, pinned JWT algorithm, bcrypt, HMAC webhooks), weak abuse resistance and hardening: no rate limiting, login timing enumeration, unsigned webhook bodies stored, no security headers, vulnerable mail library.

## 2-3. Findings by severity
14 findings plus one added during remediation (S15): High 2, Medium 5, Low 7, Info 1.

## 4-5. Status

| ID | Severity | Status | Control implemented | Verification |
| --- | --- | --- | --- | --- |
| S1 | High | FIXED | Redis-backed limiter (`infra/rate-limit`), per-client limits on login, registration, order creation, promocode application; login lockout after 5 failures per account and client for 15 min, plus 50 per account; `429` with `Retry-After` | `test/23` (5 cases); stack: 6th wrong login through nginx gets `429`, a forged `X-Forwarded-For` does not reset the budget |
| S2 | Medium | FIXED | Unknown emails are compared against a cost-12 dummy hash; seed now uses cost 12 like registration | unit `auth.service.spec.ts`; stack: unknown 282 ms vs registered 281 ms (was 3 ms vs 72 ms) |
| S3 | Medium | FIXED | Signature checked before anything is stored; unsigned requests store metadata only and are limited to 30 per minute per client | `test/23` (2 cases) |
| S4 | Medium | FIXED | nginx: CSP, `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, `server_tokens off`. API: no `X-Powered-By`, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `default-src 'none'` CSP | `test/23`; stack headers checked with curl; in the browser every screen renders, the API is reachable, an injected inline script is blocked (`script-src-elem` violation) |
| S5 | Medium | PARTIALLY FIXED | `Referrer-Policy: no-referrer` stops the order token leaking to other sites | header verified; token still in the URL by design |
| S6 | Medium | PARTIALLY FIXED | CSP blocks inline and third-party scripts | verified in browser; token still in `localStorage` |
| S7 | High | FIXED | `nodemailer` 7 -> 10.6.7 (ships its own types, `@types/nodemailer` removed) | `pnpm audit --prod`: no advisories; real order on the stack: mail delivered to Mailpit with Message-ID `<order_created.<orderId>@localhost>` |
| S8 | Low | FIXED | `semver` pinned to `^7.8.6` through `pnpm-workspace.yaml` overrides | lockfile has no `semver@7.8.5`; audit clean |
| S9 | Low | FIXED | Swagger mounted only with `SWAGGER_ENABLED=true`; compose enables it for local work | `test/23` (`/docs` 404 when off); stack `/docs` 200 with compose |
| S10 | Low | FIXED | More than 10 attribute filters answer `400` | `test/23` |
| S11 | Low | FIXED | With `NODE_ENV=production` the API refuses to start on the development JWT or webhook secrets | unit `env.production.spec.ts` (4 cases) |
| S12 | Low | FIXED | Backend image runs as `node` | `docker compose exec backend id -un` = `node`; `setup` (migrate + seed) exits 0 |
| S13 | Low | UNRESOLVED (accepted) | none; guest carts hold no personal data | n/a |
| S14 | Info | PARTIALLY FIXED | warning log lines for every limit hit, including lockouts and unsigned webhooks | log line seen; no persistent audit trail |
| S15 | Low | UNRESOLVED | JWTs cannot be revoked before their 1-day expiry (no logout on the server, no token version) | n/a |

## Not applicable after review
- **File upload and download:** none exist; product photos are URLs validated as http(s).
- **SSRF:** the only server-side HTTP client calls `PAYMENT_API_URL` from the environment; no user-supplied URL is fetched.
- **Password reset and email verification:** these flows do not exist.
- **GraphQL and WebSocket:** not used.
- **CSRF:** authentication is a bearer header, no auth cookies; the order token is a URL capability, not a cookie.
- **Open redirect:** the SPA only navigates to its own routes and to the payment URL returned by the server.
- **Command injection, path traversal, unsafe deserialization, RCE:** no shell calls, file system paths from input, or dynamic code evaluation.

## 6. Files modified
- `backend/src/infra/rate-limit/` (new: limiter, guard, module, limits, 429 exception)
- `backend/src/app.module.ts`, `backend/src/configure-app.ts`, `backend/src/config/env.validation.ts`
- `backend/src/modules/auth/auth.controller.ts`, `auth.service.ts`
- `backend/src/modules/cart/cart.controller.ts`, `backend/src/modules/orders/orders.controller.ts`
- `backend/src/modules/payments/payments.controller.ts`, `webhooks.service.ts`
- `backend/src/modules/catalog/catalog.service.ts`, `backend/src/shared/filters/http-exception.filter.ts`
- `backend/package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `backend/Dockerfile`, `backend/prisma/seed.mjs`
- `frontend/nginx.conf`, `docker-compose.yml`
- tests: `backend/test/23-abuse.e2e-spec.ts`, `backend/src/config/env.production.spec.ts`, `backend/src/modules/auth/auth.service.spec.ts`, `backend/test/kit/{api,db,env}.ts`

## 8-9. Test results
- Backend unit: 88 passed. Backend e2e: 270 passed (22 suites, including all earlier business-logic, race and injection suites).
- Lint and type check clean. `pnpm audit --prod`: backend and frontend report no advisories.
- `pnpm gen:api` leaves `api.gen.ts` unchanged, so the HTTP contract did not change.
- Each new test failed before its fix (9 of 11 abuse cases reproduced the finding).

## 10. Newly discovered during remediation
- **IP spoofing through the proxy:** nginx appended the client's `X-Forwarded-For`, so a forged header would have given every request a fresh rate-limit budget. nginx now overwrites it with the connecting address, and the API trusts forwarded addresses only from loopback and private networks. Verified on the stack.
- **Seed hash cost:** seeded users had cost 10 while registration uses 12, which would have kept a timing difference. Seed now uses 12.
- **Frontend demo mode (product, not security):** the current frontend build runs in a browser-only demo mode unless built with `VITE_DEMO=false`, so the Docker web container does not use the real API. This came from the parallel redesign work and was left untouched here.

## 11. Remaining risks and recommendations
- Rate limits are per process scale 1 and per client IP. Behind a corporate NAT many users share one budget; limits are well above normal use.
- A lockout can be triggered against someone else's account (per-account limit of 50 failures per 15 minutes); it expires on its own.
- If Redis is down, limits fail open (logged) so the shop keeps selling.
- The API port trusts forwarded headers from private networks; in a deployment the API must only be reachable through the proxy.
- Next: persistent security audit log; MFA for staff; `HttpOnly` cookie sessions with CSRF protection; token revocation; CI gates (`pnpm audit --prod --audit-level high`, secret scanning); TLS with HSTS in the deployment; least-privilege database role.

## 12. Final assessment
The confirmed High and Medium findings are fixed and verified except S5 and S6, which are reduced but need contract changes to remove. This report does not claim the application is secure: it covers the code in this repository at this date, and the remaining items above are open.
