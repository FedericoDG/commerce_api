# Acceptance Criteria Matrix

Maps every acceptance criterion from `commerce-api-sdd-v1.0.md` §10 (`AC-001` through `AC-026`) to reproducible automated test evidence.

## How to reproduce

```bash
# 1. Start the isolated PostgreSQL instance
docker compose up -d db

# 2. Run the full suite (custom published port example)
TEST_DATABASE_URL='postgresql://commerce:commerce_dev_password@localhost:55432/commerce_api_test?schema=public' npm test
```

`npm test` runs Vitest with a global setup that creates the `commerce_api_test` database when missing and resets it from migrations before each run. The suite is sequential because test files share that isolated database.

## AC-001 to AC-026

| ID     | Criterion                 | Automated evidence                                                                          | Test title / behavior                                                                                                                                                                |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-001 | User registration         | `tests/integration/auth.test.ts`                                                            | `AC-001: ADMIN registers a normalized STAFF user without leaking the password`                                                                                                       |
| AC-002 | Duplicate email           | `tests/integration/auth.test.ts`                                                            | `AC-002: rejects duplicate emails with 409 regardless of case`                                                                                                                       |
| AC-003 | Valid login               | `tests/integration/auth.test.ts`                                                            | `AC-003: valid login returns an access token and sets an HttpOnly refresh cookie`                                                                                                    |
| AC-004 | Invalid login             | `tests/integration/auth.test.ts`                                                            | `AC-004: invalid login never reveals whether the email exists` (unknown email and wrong password identical)                                                                          |
| AC-005 | Inactive user             | `tests/integration/auth.test.ts`, `tests/integration/users.test.ts`                         | `AC-005: inactive users cannot authenticate`; deactivation blocks login                                                                                                              |
| AC-006 | Revoked refresh token     | `tests/integration/refresh.test.ts`                                                         | `AC-006: rejects revoked or reused refresh tokens and revokes the whole family`                                                                                                      |
| AC-007 | STAFF creates product     | `tests/integration/products.test.ts`                                                        | `AC-007/AC-008: STAFF cannot create products and ADMIN creates with stock zero and normalized SKU`                                                                                   |
| AC-008 | ADMIN creates product     | `tests/integration/products.test.ts`                                                        | Same test: ADMIN creation returns 201 with normalized SKU, price and stock 0                                                                                                         |
| AC-009 | Duplicate SKU             | `tests/integration/products.test.ts`                                                        | `AC-009: rejects duplicate SKUs regardless of case and whitespace`                                                                                                                   |
| AC-010 | Inactive product in order | `tests/integration/orders-confirm.test.ts`, `tests/integration/orders-create.test.ts`       | `AC-010: rejects confirmation when a product is inactive`; inactive products rejected at creation (`PRODUCT_INACTIVE`)                                                               |
| AC-011 | Initial stock             | `tests/integration/inventory-movements.test.ts`                                             | `AC-011/AC-013: ENTRY and EXIT update stock and history together` (ENTRY from stock 0)                                                                                               |
| AC-012 | Exit above stock          | `tests/integration/inventory-movements.test.ts`                                             | `AC-012: rejects EXIT above available stock without partial changes`                                                                                                                 |
| AC-013 | Manual movement           | `tests/integration/inventory-movements.test.ts`                                             | `AC-011/AC-013: ENTRY and EXIT update stock and history together`                                                                                                                    |
| AC-014 | Order without items       | `tests/integration/orders-create.test.ts`                                                   | `AC-014: rejects orders without items or with more than 50 items`                                                                                                                    |
| AC-015 | Client-manipulated price  | `tests/integration/orders-create.test.ts`                                                   | `AC-015: rejects client-supplied prices, subtotals or totals`                                                                                                                        |
| AC-016 | Order created             | `tests/integration/orders-create.test.ts`                                                   | `AC-016: creates a PENDING order with snapshots and backend-calculated amounts without touching stock`                                                                               |
| AC-017 | Order confirmed           | `tests/integration/orders-confirm.test.ts`                                                  | `AC-017: confirms an order, deducts all stock and creates ORDER_OUT movements`                                                                                                       |
| AC-018 | Insufficient stock        | `tests/integration/orders-confirm.test.ts`                                                  | `AC-018: rejects insufficient stock without partial deductions`                                                                                                                      |
| AC-019 | Duplicate confirmation    | `tests/integration/orders-confirm.test.ts`                                                  | `AC-019: rejects duplicate confirmation without deducting stock twice`                                                                                                               |
| AC-020 | Confirmed order cancelled | `tests/integration/orders-cancel.test.ts`                                                   | `AC-020: cancelling a CONFIRMED order returns stock once with ORDER_RETURN`; concurrent cancellation test                                                                            |
| AC-021 | Completed order           | `tests/integration/orders-cancel.test.ts`                                                   | `AC-021: rejects cancellation of COMPLETED orders`                                                                                                                                   |
| AC-022 | Two concurrent orders     | `tests/integration/orders-confirm.test.ts`                                                  | `AC-022: two concurrent confirmations never produce negative stock or partial effects`                                                                                               |
| AC-023 | Transaction error         | `tests/integration/orders-confirm.test.ts`, `tests/integration/inventory-movements.test.ts` | `AC-018` rollback after first item deduction when a later item fails; invalid movement payloads leave stock and history unchanged; additional forced-failure coverage added in T-036 |
| AC-024 | STAFF user                | `tests/integration/users.test.ts`                                                           | `AC-024: STAFF cannot administer users and anonymous callers are rejected`                                                                                                           |
| AC-025 | Documentation             | `tests/integration/docs.test.ts`                                                            | `AC-025: publishes a valid OpenAPI document describing every endpoint`; Swagger UI served without authentication                                                                     |
| AC-026 | Docker Compose            | `docker compose up --build` verification (T-006) and from-scratch verification in T-038     | PostgreSQL healthy, API healthy on `/health`; full from-scratch flow including migrations, seed, tests and Swagger executed in T-038                                                 |

## Business rules RB-001 to RB-008

| Rule   | Evidence                                                                                                                                                                                                                 |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| RB-001 | `tests/integration/users.test.ts`: role creation/update, duplicate email, no physical delete, last active ADMIN protection including concurrency                                                                         |
| RB-002 | `tests/integration/auth.test.ts`, `refresh.test.ts`, `auth-session.test.ts`: hashing, token rotation, reuse/revocation, logout revocation                                                                                |
| RB-003 | `tests/integration/categories.test.ts`: case-insensitive uniqueness, logical deactivation; `products.test.ts`: inactive category rejected; `categories.test.ts`: unknown-field and no-delete checks                      |
| RB-004 | `tests/integration/products.test.ts`: uppercase unique SKU, positive price, stock never set via product payloads, inactive product rejected; `orders-confirm.test.ts`: inactive product rejected                         |
| RB-005 | `tests/integration/inventory-movements.test.ts`, `orders-confirm.test.ts`, `orders-cancel.test.ts`: every stock change generates a movement in the same transaction; ORDER_OUT/ORDER_RETURN only via order lifecycle     |
| RB-006 | `tests/integration/orders-create.test.ts`, `orders-confirm.test.ts`, `orders-complete.test.ts`, `orders-cancel.test.ts`: item rules, backend amounts, PENDING no stock change, transactional confirm/cancel, transitions |
| RB-007 | `tests/unit/config/env.test.ts`: ISO 4217 currency validation; `orders-create.test.ts`: currency snapshot and Decimal amounts                                                                                            |
| RB-008 | `tests/integration/orders-confirm.test.ts` AC-022, `orders-cancel.test.ts` concurrent cancellation, `inventory-movements.test.ts` concurrent EXIT; T-036 adds forced-failure atomicity checks                            |

## Unit and contract coverage

| Area                      | Test file                                                                              |
| ------------------------- | -------------------------------------------------------------------------------------- |
| Environment validation    | `tests/unit/config/env.test.ts`                                                        |
| Typed error mapping       | `tests/unit/shared/errors.test.ts`, `tests/integration/error-handler.test.ts`          |
| Validation middleware     | `tests/integration/validate.test.ts`                                                   |
| Pagination/sort whitelist | `tests/unit/shared/pagination.test.ts`                                                 |
| Argon2id passwords        | `tests/unit/shared/password.test.ts`, `tests/integration/password-persistence.test.ts` |
| JWT access tokens         | `tests/unit/shared/jwt.test.ts`, `tests/integration/authenticate.test.ts`              |
| HTTP security             | `tests/integration/security.test.ts`                                                   |
| Role authorization        | `tests/integration/authorize.test.ts`                                                  |
| Test database plumbing    | `tests/integration/database-smoke.test.ts`                                             |
| Seed idempotency          | `tests/integration/seed.test.ts`                                                       |
