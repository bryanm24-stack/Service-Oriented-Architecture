> Arsip versi sebelumnya. Kontrak dan panduan aktif: [SOA-20261214-29.md](SOA-20261214-29.md) dan [README final](../README.md). Fitur tips gratis, anggaran, Rekening & target sudah dihapus.

# Milestone 30 November 2026 — Wish payments and access/session audit

## 1. Wish: confirmed cash and installment expenses

### API changes
- `POST /api/v1/wishes/:id/pay` accepts only `{ "actual_amount": number }` and requires `Idempotency-Key`.
- `POST /api/v1/wishes/:id/down-payment/pay` records the configured DP only after confirmation; requires `Idempotency-Key`.
- `POST /api/v1/wishes/:id/installments/:installmentId/pay` records the exact saved schedule amount after confirmation; requires `Idempotency-Key`.
- `GET /api/v1/wishes` and `GET /api/v1/wishes/:id` include payment history and installment snapshots.
- All wish operations are scoped to `req.user.id`; IDs from the body cannot choose another owner.

The `wish_payments` table is an append-only payment receipt index. The additive SQL migration backfills legacy cash and paid-installment receipts from their existing Transaction references without creating new expenses. Old DP entries are not fabricated: the previous implementation did not record a DP expense, so an unrecorded DP remains visible as awaiting confirmation. It links each confirmed expense to its wish, user, optional installment, and transaction. `(user_id, idempotency_key)` and `installment_id` are unique. The parent wish and target schedule are locked in the same Sequelize transaction as Transaction, WishPayment, and paid status updates. A retry with the same key returns the prior receipt. A second key for an already-paid cash wish/period/DP receives HTTP 409 and does not create another expense.

Cash purchase stores the validated actual price as one `expense` Transaction and updates the wish as purchased in the same DB transaction. This is bookkeeping only; it does not transfer funds or query a bank.

Installment DP is recorded as an expense only when the user confirms it. Each period is recorded once from its saved amount snapshot. The final period absorbs integer-cent rounding. Wish updates after payment preserve paid schedules and payment receipts; only remaining planned schedules are regenerated. Paid plans cannot be rewritten, the payment method cannot change after a payment, and a paid DP cannot be changed. Conflicts return 409.

### Interest calculation
Installment plans support `interest_rate` as a nominal flat annual percentage from 0 to 100, with two decimal places. Interest is rounded to the nearest cent on `(price - down_payment) * rate * tenor_months / 1200`; saved schedule amounts sum exactly to the installment total and the last period receives the rounding remainder. Cash plans require zero interest. This is a simple flat-interest planning convention, not a lender quotation.

### Browser UI
- Cash asks for the actual purchase price and labels the action as recording an expense, not transferring money.
- Installment UI shows DP, total paid, remaining amount, rate, total interest, due date, period status, and expense transaction reference.
- DP and each installment have separate confirmation actions. After redirect/refresh the page reads the payment history and schedule state from the API.
- Laravel generates an idempotency key per submission. Even if the browser retries with a new key after a timeout, the locked paid state prevents a duplicate expense.

## 2. Access and session audit

### Backend controls verified by source inspection
- `/api/v1/*` routes are behind `verifyJWT`; it checks signature, issuer, audience, token expiry, a live `AuthSession`, revocation and session expiry. User lookup uses Sequelize's default paranoid scope, so soft-deleted accounts cannot refresh or use an access token.
- Effective role is re-read from the database on every authenticated request. The role claim in a JWT or request body does not grant privileges.
- AI routes additionally require an active, unrevoked API key whose `user_id` matches the JWT user. Tier is a rate-limit plan, not a role or wallet balance.
- Transactions and budgets use owner filters; nested `/users/:id/transactions` and `/users/:id/budgets` assert path ownership for non-admin users. Wish, recurring, bank, wallet, usage and token purchase controllers use the authenticated user ID in their ownership predicates.
- Joi schemas reject unknown fields for wish, recurring, bank, AI and token payloads. User update schemas do not accept role fields. `user_id`/`id_user` ownership is derived from the session for ordinary users.
- Laravel calls `/auth/me` on protected page requests. The shared Axios `apiClient` uses a single-flight refresh promise, retries each request at most once after 401, and never refreshes 403. The Laravel server-side client also retries once after 401 only. Authenticated HTML and API responses now use private no-store cache headers. The service worker fetches navigations from the network and caches only static assets/offline shell, not private HTML/API/financial responses.
- Logout attempts API-side session revocation and always invalidates local Laravel session state. If the API is unreachable, server-side revocation cannot be guaranteed; the access JWT remains bounded by its 15-minute expiry and the refresh session may remain until its 7-day expiry. Do not describe this fallback as immediate global token revocation.

### Route role matrix (source-level)
| Resource | User | Admin |
|---|---|---|
| Transactions | Own CRUD/list | Global transaction access through owner scope |
| Budgets | Own CRUD/list/summary | Global access through owner scope |
| Wish/installments | Own only | Own only |
| Recurring costs | Own only | Own only |
| Bank/import | Own only | Own only |
| Token wallet/ledger/purchases | Own only | Own only |
| AI usage/key | Own JWT + matching own API key | Same; admin role does not bypass key ownership |
| Categories | Read | CRUD |
| User directory | Own profile/path | Admin directory and user management |
| Token bundle administration | Denied | Allowed |

### Findings and known gaps
1. `reportRoutes.js` and `reportController.js` are incomplete/unmounted in the current project. There is no active PDF export route to test. No claim is made that PDF cross-owner access has passed; implement and test a user-scoped PDF endpoint before treating that acceptance item as complete.
2. A live two-user/admin MySQL penetration run requires a configured database and seeded accounts. This source update adds safeguards and tests, but does not claim a live database result.
3. The access token is checked against `AuthSession` on every request. Refresh-token rotation invalidates the prior refresh token. Logout revokes the server session when the API is reachable; when unreachable, the bounded expiry described above applies.
4. API errors are centrally mapped to sanitized client messages. 405 routes use `methodNotAllowed`; ownership misses use 404; state conflicts use 409. Internal failures return a generic 500 without SQL, table names, hashes, stack traces or credentials.

## 3. Regression checks
- `js/tests/wish-calculation.test.js`: month/year tenor, zero/non-zero nominal interest, and final-cent rounding.
- `js/tests/access-audit.test.js`: source-level route/auth/session/API-key/refresh regression assertions.
- Local checks during this update: 11 targeted Node tests passed; 123 JavaScript files passed `node --check`; 91 PHP files passed `php -l`. Full application integration tests and live MySQL two-user/admin tests were not run because this environment does not contain installed Node dependencies or a configured project database.
- Run `npm test` from `js/` after `npm install`.
- Run `npm run db:migrate` from `js/` against a backed-up development database. Migration is additive and safe to rerun; do not reset data.
- Manual security matrix still required against a local MySQL database: create User A, User B and Admin; try every resource ID across accounts, including nested routes and import batch IDs. Expect 404 for foreign-owned resources, 403 for forbidden role actions, 401 for expired/revoked sessions, 409 for repeated payment, and no private data after logout/relogin.
