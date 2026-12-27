# T-001 — Source Document Review

**Sources reviewed:** `commerce-api-sdd-v1.0.md` (SDD v1.0), `plan.md` (Technical Plan v1.0.0), `task.md` (Task Breakdown, 39 tasks).
**Result:** Confirmed scope, entities, business rules, endpoints, permissions, HTTP contract and AC-001..AC-026. Unresolved doubts are recorded at the end without changing the SDD.

## 1. Confirmed scope

**In scope**

- REST/JSON Commerce API with modular monolith architecture on Node.js LTS, TypeScript `strict: true`, Express, Prisma, PostgreSQL, Zod, JWT, OpenAPI and Docker Compose.
- Single-store commerce: internal users with `ADMIN` / `STAFF` roles, catalog (categories, products), inventory with immutable audit trail, customers, and transactional orders.
- Authentication: administrative registration, login, refresh rotation with reuse detection, logout, current user.
- Traceability: every stock change creates an `InventoryMovement` in the same transaction.
- Reproducible delivery: migrations, seed, Docker Compose, Swagger UI, README in English, tests.

**Out of scope (SDD §1.3, plan §2.1)**

- Payment gateways, electronic invoicing, shipping/logistics, ERP integration, multi-tenancy, multiple branches/warehouses, persistent cart, admin frontend, email notifications, suppliers, coupons/promotions.
- No Redis, MongoDB, MySQL, NestJS, queues, microservices or frontend in v1.0.
- No feature outside the SDD; functional changes require a new SDD version (plan §12).

## 2. Confirmed stack and code organization

- Node.js LTS (environment has v24.18.0), TypeScript strict, Express, Prisma, PostgreSQL.
- Validation with Zod; unknown fields in write bodies must be rejected (SDD §7.1).
- Auth: JWT access token with configurable short expiry + opaque random refresh token stored only as hash, with expiry and revocation.
- Password hashing: Argon2id (bcrypt only if Argon2id is not viable).
- Docs: OpenAPI 3.x + Swagger UI.
- Tests: Vitest or Jest (decision documented in T-004), Supertest for HTTP, real PostgreSQL for integration and concurrency tests.
- Containers: Dockerfile + Docker Compose with persistent volume and health checks; PostgreSQL not unnecessarily published in production.
- Quality: ESLint, Prettier, TypeScript scripts `typecheck`, `lint`, `format:check`.
- Layout per plan §2.2 (`prisma/`, `src/config`, `src/middlewares`, `src/modules/*`, `src/shared/*`, `src/docs`, `tests/`), with `routes/controller/service/repository/schemas/types` per module when they add real separation.
- Controllers never contain business rules or complex Prisma queries; services coordinate rules and transactions; repositories encapsulate reusable Prisma queries.

## 3. Confirmed data model

All tables use UUID primary keys and UTC timestamps. Money uses `Decimal(12,2)` (not binary floating point).

| Entity              | Confirmed fields / notes                                                                                                                                                                                                            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `User`              | `id`, `name` (2-100), `email` unique lowercased, `passwordHash`, `role` enum ADMIN/STAFF, `isActive` default true, timestamps.                                                                                                      |
| `RefreshToken`      | `id`, `userId` FK, `tokenHash`, `expiresAt`, `revokedAt` nullable, `createdAt`, plus `familyId` and `replacedByTokenId` (plan §3.2.4) to detect reuse and revoke the whole family. Only the hash is persisted.                      |
| `Category`          | `id`, normalized `name` (unique case-insensitive, trimmed), `description` optional max 500, `isActive` default true, timestamps.                                                                                                    |
| `Product`           | `id`, `categoryId` FK, `sku` unique uppercase, `name`, `description` optional, `price` Decimal(12,2) > 0, `stock` integer default 0 non-negative, `isActive` default true, timestamps. Initial stock is never accepted in payloads. |
| `Customer`          | `id`, `name`, `email` (not unique), `phone` optional, timestamps. No authentication.                                                                                                                                                |
| `Order`             | `id`, `customerId` FK, `userId` FK, `status` enum PENDING/CONFIRMED/COMPLETED/CANCELLED, `total` Decimal(12,2), `currency` ISO 4217 snapshot, timestamps.                                                                           |
| `OrderItem`         | `id`, `orderId` FK, `productId` historical reference, snapshots `productSku` and `productName`, `quantity` > 0, `unitPrice` Decimal(12,2), `subtotal` Decimal(12,2).                                                                |
| `InventoryMovement` | `id`, `productId` FK, `userId` FK, `orderId` nullable FK, `type` enum ENTRY/EXIT/ORDER_OUT/ORDER_RETURN, `quantity` > 0, `stockBefore`/`stockAfter` >= 0, `reason` optional, `createdAt`. Append-only; no update/delete endpoints.  |

**Confirmed modeling resolutions (plan §3.2)**

1. `Product.stock` is a current counter updated only by the inventory service; stock update and `InventoryMovement` creation happen in the same transaction.
2. `OrderItem` stores `productSku` and `productName` snapshots alongside `unitPrice` and `quantity`, preserving history if the catalog changes.
3. Order has four states (`PENDING`, `CONFIRMED`, `COMPLETED`, `CANCELLED`). The SDD phrase "Definimos tres estados" is an editorial error, resolved by the plan.
4. Refresh token rotation uses `familyId` + `replacedByTokenId`; only hash stored.
5. Inventory movements are immutable from the API.
6. Logical deactivation for users, categories and products; no physical delete exposed.
7. `APP_CURRENCY` is read at startup, validated as an allowed ISO 4217 code, and stored as snapshot in each order.
8. Products are created with stock zero; initial stock enters via `POST /inventory/movements` with `ENTRY`.

**Confirmed constraints and indexes (plan §3.3)**

- Unique: `User.email`, normalized `Category.name` (resolved consistently in the database, e.g. normalized column or functional index, not only app-level check), `Product.sku`.
- Indexes on relations and filters: `Product.categoryId`, `Order.customerId`, `Order.userId`, `Order.status`, `Order.createdAt`, `InventoryMovement.productId`, `InventoryMovement.userId`, `InventoryMovement.createdAt`.
- Non-negativity constraints for stock and quantities where expressible in PostgreSQL.
- `Customer.email` is explicitly not unique.

## 4. Confirmed business rules (RB-001..RB-008)

- **RB-001 Users:** unique email; inactive users cannot authenticate; only ADMIN creates users and changes roles; no physical deletion when historical activity exists; cannot deactivate the last active ADMIN (race-safe operation).
- **RB-002 Auth:** password hashing (Argon2id); independent access/refresh expirations; refresh tokens stored hashed; every renewal rotates the refresh token; revoked/expired token cannot renew; logout revokes the corresponding refresh token.
- **RB-003 Categories:** no duplicate names ignoring case and outer whitespace; inactive category cannot receive new products; category with products cannot be deleted; categories deactivate instead of physical deletion.
- **RB-004 Products:** unique SKU normalized uppercase; positive price; non-negative stock; inactive product cannot enter new orders; product with historical orders/movements cannot be physically deleted; products deactivate via `isActive = false`.
- **RB-005 Inventory:** every stock change generates a movement; no direct stock change without audit; ENTRY increments; EXIT decrements; ORDER_OUT decrements on order confirm; ORDER_RETURN increments on confirmed order cancel; no exit above available stock; atomic changes.
- **RB-006 Orders:** at least one item; no duplicate product within an order; positive integer quantities; backend calculates all amounts and ignores/rejects client prices/subtotals/totals; products must be active at confirmation; creating a PENDING order does not modify inventory; confirming deducts all products in a single transaction; insufficient stock rejects the whole confirmation; no double confirmation; only ADMIN cancels; cancelling a confirmed order returns quantities; COMPLETED cannot be cancelled; transitions must be respected.
- **RB-007 Currency:** one currency per installation from `APP_CURRENCY`; no mixed currencies; Decimal with two decimals.
- **RB-008 Consistency/concurrency:** stock-changing operations use DB transactions; stock exits protected against races via conditional updates or locks; failed transactions roll back completely; inventory movements and stock changes persist together.

**Order lifecycle (SDD §5, plan §3.2.3)**

- `PENDING -> CONFIRMED` (ADMIN), `PENDING -> CANCELLED` (ADMIN), `CONFIRMED -> COMPLETED` (ADMIN), `CONFIRMED -> CANCELLED` (ADMIN).
- No transitions from `COMPLETED` or `CANCELLED`.
- `PENDING` does not reserve stock; a pending order may fail confirmation for insufficient stock and the API must report it clearly (e.g. `INSUFFICIENT_STOCK`).

## 5. Confirmed endpoints and permissions

Base prefix: `/api/v1`. Authentication/authorization applied per route, not globally.

| Method | Endpoint                   | Access                   |
| ------ | -------------------------- | ------------------------ |
| POST   | `/auth/register`           | ADMIN                    |
| POST   | `/auth/login`              | Public                   |
| POST   | `/auth/refresh`            | Public + refresh token   |
| POST   | `/auth/logout`             | Authenticated            |
| GET    | `/auth/me`                 | Authenticated            |
| POST   | `/users`                   | ADMIN                    |
| GET    | `/users`                   | ADMIN                    |
| GET    | `/users/:id`               | ADMIN                    |
| PATCH  | `/users/:id`               | ADMIN                    |
| PATCH  | `/users/:id/status`        | ADMIN                    |
| POST   | `/categories`              | ADMIN                    |
| GET    | `/categories`              | ADMIN / STAFF            |
| GET    | `/categories/:id`          | ADMIN / STAFF            |
| PATCH  | `/categories/:id`          | ADMIN                    |
| PATCH  | `/categories/:id/status`   | ADMIN                    |
| POST   | `/products`                | ADMIN                    |
| GET    | `/products`                | ADMIN / STAFF            |
| GET    | `/products/:id`            | ADMIN / STAFF            |
| PATCH  | `/products/:id`            | ADMIN                    |
| PATCH  | `/products/:id/status`     | ADMIN                    |
| GET    | `/inventory`               | ADMIN / STAFF            |
| GET    | `/inventory/:productId`    | ADMIN / STAFF            |
| POST   | `/inventory/movements`     | ADMIN / STAFF            |
| GET    | `/inventory/movements`     | ADMIN / STAFF (see D-01) |
| GET    | `/inventory/movements/:id` | ADMIN / STAFF (see D-01) |
| POST   | `/customers`               | ADMIN / STAFF            |
| GET    | `/customers`               | ADMIN / STAFF            |
| GET    | `/customers/:id`           | ADMIN / STAFF            |
| PATCH  | `/customers/:id`           | ADMIN / STAFF            |
| POST   | `/orders`                  | ADMIN / STAFF            |
| GET    | `/orders`                  | ADMIN / STAFF            |
| GET    | `/orders/:id`              | ADMIN / STAFF            |
| POST   | `/orders/:id/confirm`      | ADMIN                    |
| POST   | `/orders/:id/complete`     | ADMIN                    |
| POST   | `/orders/:id/cancel`       | ADMIN                    |

**No endpoints** for physical deletion of users, categories, products or customers; no update/delete for inventory movements; no general edit of orders after creation.

**Query parameters confirmed**

- `GET /products`: `page` (default 1), `limit` (default 20, max 100), `search` (name or SKU), `categoryId`, `isActive`, `sortBy` (`name`, `price`, `createdAt`), `sortOrder` (`asc`/`desc`).
- `GET /inventory/movements`: `productId`, `type`, `userId` (ADMIN only), `from`, `to`, `page`, `limit`.
- `GET /orders`: `status`, `customerId`, `from`, `to`, `page`, `limit`, `sortOrder`.
- Shared pagination: `page` default 1, `limit` default 20, max 100; only declared sort fields allowed.

**Payload validation highlights (SDD §7)**

- General: valid UUID, valid email, trimmed strings with length limits, positive integer quantities, positive Decimal price with max 2 decimals, `page >= 1`, `limit` 1-100, ISO 8601 dates, allowed sort fields/enums. Unknown write-body fields rejected.
- Register: `name` 2-100, valid email lowercased, `password` min 12 chars, no client-chosen role. Example: `{"name":"John Smith","email":"john@example.com","password":"SecurePassword123"}`.
- Product: `sku` 3-50, `name` 2-150, `description` max 2000, existing active category, `price > 0`, no stock field. Example price `"89.90"`.
- Inventory movement: existing product, positive integer quantity, reason mandatory for ENTRY and EXIT, only ENTRY/EXIT allowed from endpoint, EXIT checks sufficient stock, responsible user from token.
- Order creation: existing customer, 1-50 distinct items, valid productId, no repeated products, positive integer quantity, client price/subtotal rejected, backend computes total.
- Malicious-data protection: no client properties used directly to build Prisma queries, no mass assignment, secrets/hashes/tokens never exposed, body size limit, auth rate limiting, Helmet, restrictive CORS, no stack traces in production.

## 6. Confirmed HTTP contract

- Success envelope: `{ "success": true, "data": { ... } }`.
- Paginated envelope: `{ "success": true, "data": [], "meta": { "page": 1, "limit": 20, "total": 45, "totalPages": 3 } }`.
- Error envelope: `{ "success": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "Insufficient stock for product", "details": { "productId": "UUID", "available": 2, "requested": 5 } } }`.
- Stable error codes independent of message text.
- HTTP codes: 200 OK, 201 created, 204 no content, 400 invalid data, 401 unauthenticated, 403 forbidden, 404 not found, 409 business conflict, 422 business rule unsatisfied, 429 rate limit exceeded, 500 internal error.
- Money values are serialized as decimal strings (example: `"89.90"`).

## 7. Confirmed acceptance criteria (SDD §10)

| ID     | Criterion                 | Expected result                          |
| ------ | ------------------------- | ---------------------------------------- |
| AC-001 | User registration         | User created successfully                |
| AC-002 | Duplicate email           | Rejected with 409                        |
| AC-003 | Valid login               | Returns tokens                           |
| AC-004 | Invalid login             | Does not reveal whether the email exists |
| AC-005 | Inactive user             | Cannot authenticate                      |
| AC-006 | Revoked refresh token     | Renewal rejected                         |
| AC-007 | STAFF creates product     | Access denied                            |
| AC-008 | ADMIN creates product     | Product created                          |
| AC-009 | Duplicate SKU             | Rejected                                 |
| AC-010 | Inactive product in order | Confirmation rejected                    |
| AC-011 | Initial stock             | Registered via ENTRY                     |
| AC-012 | Exit above stock          | Operation rejected                       |
| AC-013 | Manual movement           | Stock and history updated together       |
| AC-014 | Order without items       | Rejected                                 |
| AC-015 | Client-manipulated price  | Field rejected                           |
| AC-016 | Order created             | Status PENDING                           |
| AC-017 | Order confirmed           | Stock deducted                           |
| AC-018 | Insufficient stock        | No partial deduction                     |
| AC-019 | Duplicate confirmation    | Operation rejected                       |
| AC-020 | Confirmed order cancelled | Stock returned once                      |
| AC-021 | Completed order           | Cancellation not allowed                 |
| AC-022 | Two concurrent orders     | No negative stock                        |
| AC-023 | Transaction error         | No partial changes remain                |
| AC-024 | STAFF user                | Cannot administer users                  |
| AC-025 | Documentation             | Swagger allows exploring endpoints       |
| AC-026 | Docker Compose            | System runnable from scratch             |

## 8. Resolved ambiguities (recorded, SDD unchanged)

- **R-01 — Order states:** SDD §5 says "tres estados" but lists four and defines four transitions; plan §3.2.3 resolves to four states.
- **R-02 — Delete endpoints:** SDD role table mentions deleting products/categories and rules mention restrictions, but SDD §6 exposes no DELETE endpoints; plan §3.2.6/§3.3 resolves to logical deactivation via status endpoints only.
- **R-03 — Stock counter:** `Product.stock` is updated only by the inventory service inside a transaction that also writes the movement (plan §3.2.1).
- **R-04 — Order item history:** snapshots of SKU, name, unit price and currency preserve history (plan §3.2.2, SDD §11.3).
- **R-05 — Refresh token family:** add `familyId` and `replacedByTokenId`, store only hash (plan §3.2.4, SDD §11.1).
- **R-06 — Initial stock:** products start at zero; stock enters via `POST /inventory/movements` ENTRY (plan §3.2.8).
- **R-07 — Currency:** `APP_CURRENCY` single ISO 4217 code stored per order as snapshot (plan §3.2.7).
- **R-08 — Customer email:** explicitly non-unique (SDD §6.6, plan §3.3).
- **R-09 — Immutable audit:** inventory movements have no update/delete endpoints (plan §3.2.5).

## 9. Decisions resolved with the user

- **R-10 — Audit consultation permission (was D-01):** `GET /inventory/movements` and `GET /inventory/movements/:id` are accessible to ADMIN and STAFF; the `userId` filter is restricted to ADMIN. SDD §2 role matrix was corrected to match §6.5, removing the contradiction (editorial correction, no functional change).
- **R-11 — Refresh token transport (was D-02):** the refresh token is delivered and read from an `HttpOnly` cookie (`Secure` in HTTPS/production, `SameSite=Lax`), scoped to the auth endpoints; the access token is returned in the JSON response and sent as `Bearer` in the `Authorization` header. No mixing with body-based refresh tokens. Swagger and README must describe this mechanism.
- **R-12 — Registration vs user creation (was D-03):** `POST /auth/register` (ADMIN only) always creates a `STAFF` user and rejects a role in the payload; `POST /users` (ADMIN only) is the endpoint that accepts a `role` field (ADMIN/STAFF). Role changes happen via `PATCH /users/:id`.
- **R-13 — Seed admin provisioning (was D-04):** the development seed reads `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` from the environment; both are required and there is no insecure default password. The seed is idempotent.

## 10. Proposed defaults (non-blocking; proceed unless corrected)

- **D-05 — Health endpoints (T-008):** `GET /health` (app availability) and `GET /health/ready` (PostgreSQL connectivity).
- **D-06 — Error code catalog (T-010):** documented stable catalog (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `BUSINESS_RULE_VIOLATION`, `INSUFFICIENT_STOCK`, `RATE_LIMITED`, `INTERNAL_ERROR`), extended only as rules require.
- **D-07 — `GET /inventory` response shape (T-023):** paginated stock entries with the shared pagination defaults; `GET /inventory/:productId` returns stock detail for the product.
- **D-08 — PATCH and status bodies (T-020/T-021/T-022/T-026):** PATCH accepts partial allowed fields only (unknown fields rejected); status endpoints accept `{ "isActive": boolean }`.
- **D-09 — Order listing default sort (T-028):** order by `createdAt` descending by default, allowed `asc`/`desc`.
- **D-10 — Swagger route (T-032):** Swagger UI at `/api/docs` with an OpenAPI JSON endpoint.
- **D-11 — Basic logging (T-008):** minimal structured console logging with redaction of tokens, passwords and hashes.
- **D-12 — `JWT_ACCESS_EXPIRES_IN` format (T-005/T-016):** duration string (e.g. `15m`); `REFRESH_TOKEN_TTL_DAYS` is an integer number of days.
- **D-13 — Rate limit scope (T-013):** applies to the configured auth endpoints (`/auth/login`, `/auth/register`, `/auth/refresh`), returning the standard 429 error envelope.
- **D-14 — Login failure messages (T-015):** identical generic 401 response (`INVALID_CREDENTIALS`) for unknown email, wrong password and inactive user.
- **D-15 — Unspecified length limits (T-026, etc.):** customer name 2-150, phone max 30, movement `reason` max 500.
