# Security audit (Mode 1, read-only)

Date: 2026-12-18. Scope: `backend/` (NestJS API, Prisma schema and migrations, jobs, mail, payment integration), `frontend/` (React SPA, nginx), `docker-compose.yml`, Dockerfiles, dependencies. No code was changed during this mode.

Method: read every controller, guard, service that touches money, auth or user data, all raw SQL, the webhook handler, the mailer, the SPA's storage and URL handling, nginx and compose configs. Ran `pnpm audit --prod` for both apps. Confirmed behaviour against the local stack only (`localhost`, seeded test data), with non-destructive requests.

## Executive summary

The core business logic is in good shape: there is no SQL injection surface (every raw query is a tagged template, no `*Unsafe` calls), object-level access is enforced on the server for orders, carts, addresses and payments, roles are re-read from the database on every request, the JWT algorithm is pinned, passwords use bcrypt with cost 12, and the payment webhook is authenticated with a constant-time HMAC check.

The weak area is **abuse resistance and hardening**: there is no rate limiting anywhere, login leaks which emails exist through timing, the public webhook endpoint stores the body of every request (signed or not), no security headers are sent, and the mail library has known high-severity advisories.

Top priorities:
1. Rate limiting and temporary lockout for login, registration, checkout, promocode checks and unsigned webhooks (S1, S3).
2. Upgrade `nodemailer` (S7).
3. Security headers on the web and API responses, including a CSP and `Referrer-Policy` that keeps the order token from leaking (S4, S5).

## Findings

Status after Mode 1: all **OPEN**. "Confirmed" means reproduced on the local stack or the complete code path was read. "Theoretical" means a risk that depends on a precondition not present in the code.

| ID | Severity | Confidence | Area | Finding |
| --- | --- | --- | --- | --- |
| S1 | High | Confirmed | API abuse | No rate limiting or lockout on any endpoint |
| S2 | Medium | Confirmed | Auth | Login response time reveals whether an email is registered |
| S3 | Medium | Confirmed | API abuse | Unauthenticated webhook requests are stored in full, without limit |
| S4 | Medium | Confirmed | Config | No security headers on API or web; framework and server version disclosed |
| S5 | Medium | Confirmed | Data exposure | Order access token travels in the URL and can leak through `Referer` |
| S6 | Medium | Theoretical | Frontend | JWT kept in `localStorage`; any XSS would take over the account |
| S7 | High | Advisory confirmed, reachability low | Dependencies | `nodemailer` 7.x has 4 high and 15 moderate advisories |
| S8 | Low | Confirmed (dependency) | Dependencies | `semver` ReDoS advisory through `bullmq` |
| S9 | Low | Confirmed | Info disclosure | Swagger UI and the OpenAPI document are public, also through the web proxy |
| S10 | Low | Confirmed | Resource use | Unbounded number of attribute filters per catalog query |
| S11 | Low | Confirmed | Config | Development secrets and seed passwords are used if nothing else is set |
| S12 | Low | Confirmed | Container | Backend container runs as root |
| S13 | Low | Theoretical | Auth | Login can attach any guest cart whose id is known |
| S14 | Info | Confirmed | Monitoring | No audit trail of failed logins and staff actions |
| S15 | Low | Confirmed | Auth | A JWT cannot be revoked before its 1-day expiry |

### S1. No rate limiting or lockout (High)
- **Where:** whole API; no throttling in `backend/src/configure-app.ts`, `main.ts` or any guard.
- **Evidence:** 30 consecutive wrong-password logins for one account from one client were all processed (`401` each, no `429`, no delay).
- **Impact:** password guessing and credential stuffing against customer and staff accounts; mass registration; checkout bots can reserve all stock of a product for 15 minutes per order (stock hoarding) without paying; promocode guessing through `POST /carts/:id/promocode`.
- **Fix:** a Redis-backed limiter (Redis is already part of the stack, so limits hold across API instances) applied per route: login per IP and per account with a temporary lockout after repeated failures, registration, order creation, promocode application and unsigned webhook calls. Answer `429` with `Retry-After`. Honour `X-Forwarded-For` only from the nginx proxy on private networks.
- **Regression risk:** legitimate users behind one NAT share an IP budget; limits are set well above normal use. A lockout can be triggered against a victim's account by someone else; it is temporary (15 min) and does not block password-less buyer flows.
- **Regression test:** e2e test that the Nth login attempt gets `429` and `Retry-After`, that a different IP is not affected, and that a successful login before the limit resets the failure count.

### S2. Login timing reveals registered emails (Medium)
- **Where:** `backend/src/modules/auth/auth.service.ts`, `login`: `bcrypt.compare` runs only when the user exists.
- **Evidence:** unknown email answered in about 3 ms, known email with a wrong password in about 72 ms.
- **Impact:** an attacker can build a list of customer and staff emails for phishing or targeted guessing.
- **Fix:** compare against a fixed dummy hash when the user does not exist, so both paths cost one bcrypt comparison.
- **Note:** `POST /auth/register` answers `EMAIL_TAKEN` by design so a buyer knows to sign in; with S1's registration limit this stays an accepted, rate-limited disclosure.
- **Regression test:** unit test that `compare` is called when the user is missing.

### S3. Unsigned webhook requests are stored without limit (Medium)
- **Where:** `backend/src/modules/payments/webhooks.service.ts`, `handle`: a `webhook_events` row with the full body is created before the signature is checked.
- **Impact:** anyone can fill the database with up to 100 KB per request (Express body limit), and fill the admin webhook log with junk.
- **Fix:** verify the signature first; for unsigned requests store only metadata (no body) and rate-limit them per IP.
- **Regression test:** an unsigned request leaves no body in the log; a signed one is still stored in full.

### S4. Missing security headers (Medium)
- **Where:** `frontend/nginx.conf`, `backend/src/configure-app.ts`.
- **Evidence:** API sends `X-Powered-By: Express`; nginx sends `Server: nginx/1.27.5`; neither sends `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`/`frame-ancestors`, or `Referrer-Policy`.
- **Impact:** the shop can be framed (clickjacking on checkout and staff screens); no CSP to contain an XSS; version banners help attackers pick exploits.
- **Fix:** nginx: `server_tokens off`, CSP limited to the app's own origin plus `https:`/`data:` images, `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`. API: remove `X-Powered-By`, add `nosniff`, `frame-ancestors 'none'` and a `default-src 'none'` CSP on JSON responses (Swagger UI excluded).
- **Regression risk:** a CSP that is too strict breaks the SPA; verified by loading every screen in a browser.

### S5. Order token in the URL (Medium)
- **Where:** `GET /orders/:id?token=`, order emails, `frontend/src/features/orders/OrderPage.tsx`.
- **Impact:** the token grants read, pay and cancel on a guest order. It is in the URL by design (link from the email), so it can leak through the `Referer` header when the order page links to the payment page or any external resource, and through proxy logs.
- **Fix (non-breaking):** `Referrer-Policy: no-referrer` on the SPA (S4). Moving the token out of the URL would change the email link contract and is listed as a long-term improvement.

### S6. JWT in localStorage (Medium, theoretical)
- **Where:** `frontend/src/shared/session.ts`.
- **Impact:** any script running in the page can read the token. No XSS sink was found: React escapes output, there is no `dangerouslySetInnerHTML`, no `eval`, image URLs are validated as http(s) on the server, and the refund reason is HTML-escaped in emails.
- **Fix now:** the CSP from S4 removes inline and third-party scripts, which is the main containment.
- **Long term:** an `HttpOnly`, `SameSite=Strict` cookie session with CSRF protection. This changes the auth contract, so it is not part of this remediation.

### S7. nodemailer advisories (High, dependency)
- **Where:** `backend/package.json`, `nodemailer ^7.0.13`.
- **Evidence:** `pnpm audit --prod`: 4 high (quadratic address parsing, TLS validation in OAuth2 token fetch, `raw` option bypassing file access limits), 15 moderate (CRLF and address-parsing issues), 1 low. All are fixed in `>=10.1.4`.
- **Reachability:** the recipient address comes from the buyer (validated with `IsEmail` first), subject and body are static or escaped, OAuth2 and `raw` are not used. Exploitability is low, but the address parser issues are on a buyer-controlled path.
- **Fix:** upgrade to the current 10.x release and its types; run the mailer unit tests and the e2e suites that send mail.

### S8. semver ReDoS through bullmq (Low)
- **Where:** transitive `bullmq > semver <7.8.6`. Only Redis server version strings reach it, never user input.
- **Fix:** pin `semver >=7.8.6` through `pnpm.overrides`.

### S9. Public API documentation (Low)
- **Where:** `backend/src/configure-app.ts` mounts Swagger at `/docs`, reachable through the web proxy at `/api/docs`.
- **Fix:** mount it only when `SWAGGER_ENABLED=true`; compose enables it for local development.

### S10. Unbounded attribute filters (Low)
- **Where:** `backend/src/modules/catalog/catalog.service.ts`, `variantFilter`; `ListProductsDto.attributes` has no size limit.
- **Impact:** one anonymous request can carry hundreds of JSON-path conditions (up to the query parser's 1000-parameter limit), making the catalog query expensive.
- **Fix:** reject more than 10 attribute filters with `400`.

### S11. Development defaults (Low)
- **Where:** `docker-compose.yml` falls back to development JWT and webhook secrets; `backend/prisma/seed.mjs` uses a well-known default password for seeded admin, manager and customers; the README documents them.
- **Status:** acceptable for local development (all ports bind to `127.0.0.1`), dangerous if the compose file is reused for a deployment.
- **Fix:** the API refuses to start with the known development secrets when `NODE_ENV=production`.

### S12. Container runs as root (Low)
- **Where:** `backend/Dockerfile` has no `USER`.
- **Fix:** run as the image's unprivileged `node` user.

### S13. Guest cart merge by id (Low, theoretical)
- **Where:** `AuthService.login` with `cartId`, `CartService.mergeGuestCart`.
- **Impact:** a signed-in user could pull someone else's guest cart into their own if they knew its random UUID; carts hold no personal data or payment state. No change.

### S14. No security audit trail (Info)
- Failed logins, lockouts and staff actions (status changes, refunds, catalog edits) are not written to a security log. Lockouts and rejected webhooks get a warning log line as part of S1/S3; a full audit log is a long-term item.

## Checked and fine
- **SQL injection:** all `$queryRaw`/`$executeRaw` use tagged templates; no `$queryRawUnsafe`, `$executeRawUnsafe` or `Prisma.raw`. Sorting is whitelisted.
- **IDOR:** orders require the link token or the owning user (`buyerAccess`), payments too (fixed earlier today), carts check the owner, addresses filter by `userId`, staff routes use `JwtAuthGuard` + `RolesGuard`.
- **Privilege escalation:** the role is loaded from the database on every request, so a demoted user loses access at once; registration cannot set a role.
- **JWT:** HS256 pinned for signing and verification, secret length validated at startup, 1-day expiry.
- **Passwords:** bcrypt cost 12, length 8 to 72.
- **Webhook authenticity:** HMAC-SHA256 over the raw body, `timingSafeEqual`, replay handled by event-id dedupe.
- **Mass assignment:** `ValidationPipe({ whitelist: true })` strips unknown fields; DTOs do not expose role, totals or statuses.
- **Error handling:** unknown errors return a generic 500 body; NUL bytes and oversized numbers return 400 (fixed earlier today).
- **CORS:** not enabled; the SPA calls the API through the same origin.
- **Email:** user-controlled text is HTML-escaped.
- **Secrets in git:** no `.env`, keys or credentials are tracked.
- **Network exposure:** every compose port binds to `127.0.0.1`.
- **Frontend dependencies:** `pnpm audit --prod` reports none.

## Endpoint security matrix

| Endpoint | Auth | Authorization | Validation | Rate limit (now) | Risk |
| --- | --- | --- | --- | --- | --- |
| `POST /auth/register` | none | n/a | DTO | none | S1 mass registration, email disclosure |
| `POST /auth/login` | none | n/a | DTO | none | S1 brute force, S2 enumeration, S13 |
| `GET /auth/me` | JWT | self | n/a | none | ok |
| `GET /products`, `/products/:id`, `/categories` | none | public | DTO, whitelisted sort | none | S10 |
| `GET /delivery-options` | none | public | DTO | none | ok |
| `POST/GET/PATCH/DELETE /carts...` | optional JWT | owner or cart-id holder | DTO, UUID | none | S1 promocode guessing |
| `POST /orders` | optional JWT | cart owner | DTO, Idempotency-Key | none | S1 stock hoarding |
| `GET /orders/:id`, `POST /orders/:id/cancel` | token or JWT | buyer | UUID | none | S5 |
| `POST /orders/:id/payments` | token or JWT | buyer | UUID, Idempotency-Key | none | ok |
| `POST /webhooks/payments` | HMAC | provider | signature, shape | none | S3 |
| `GET /me/orders`, `/me/addresses...` | JWT | self | DTO | none | ok |
| `/manager/orders...`, `/manager/orders/:id/refunds...` | JWT | MANAGER, ADMIN | DTO | none | ok |
| `/admin/products...`, `/admin/variants...`, `/admin/promocodes...`, `/admin/reports...`, `/admin/*-log` | JWT | ADMIN | DTO | none | ok |
| `GET /health` | none | public | n/a | none | ok |
| `GET /docs` | none | public | n/a | none | S9 |

## Abuse scenarios

| Scenario | Existing protection | Missing | Mitigation |
| --- | --- | --- | --- |
| Password guessing, credential stuffing | bcrypt cost | throttling, lockout | S1 |
| Account enumeration | none | constant-time login | S2 |
| Mass registration | none | throttling | S1 |
| Stock hoarding with unpaid orders | 15-minute expiry | per-client order limit | S1 |
| Promocode guessing | per-customer limits | throttling | S1 |
| Webhook flooding | signature check | stop storing unsigned bodies, throttling | S3 |
| Scraping the catalog | pagination limit 100 | none needed for a public catalog | accepted |
| Privilege escalation | roles from DB, guards | none found | ok |
| Clickjacking | none | frame-ancestors | S4 |

## Remediation roadmap
- **Immediate (this change):** S1, S2, S3, S4, S5 (header), S7, S8, S9, S10, S11, S12.
- **Short term:** security audit log (S14); CAPTCHA or risk scoring on registration and checkout if abuse is observed; MFA for staff accounts; dependency and secret scanning in CI (`pnpm audit --prod --audit-level high`, gitleaks).
- **Long term:** cookie-based sessions with CSRF protection (S6); move the order token out of the URL (S5); refresh tokens with revocation; DB role with least privilege for the API (no DDL); TLS termination with HSTS in the deployment.
