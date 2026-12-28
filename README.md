# Commerce API

REST/JSON backend for managing a single-store catalog (categories and products), inventory with an immutable audit trail, customers and transactional orders. Built as a modular monolith with Node.js, TypeScript, Express, Prisma and PostgreSQL.

- Specification: `commerce-api-sdd-v1.0.md` (Commerce API SDD v1.0)
- Technical plan: `plan.md`
- Implementation decisions: `docs/decisions.md`
- Source review and resolutions: `docs/source-review.md`

## Features

- Authentication with JWT access tokens and rotating opaque refresh tokens stored as hashes in an `HttpOnly` cookie. Refresh token reuse detection revokes the whole token family.
- Role-based authorization with `ADMIN` and `STAFF` roles; roles are always read from the persisted user, never trusted from client payloads or token claims.
- Users administration with logical deactivation and protection against deactivating the last active `ADMIN` (race-safe).
- Categories and products with normalization (`Category.normalizedName`, uppercase `Product.sku`), database-level uniqueness, logical deactivation and paginated/filterable product listing.
- Inventory queries, manual `ENTRY`/`EXIT` movements and an immutable audit trail (`InventoryMovement`).
- Customers without email uniqueness and without physical deletion.
- Orders with backend-calculated Decimal amounts, historical snapshots (SKU, name, unit price, currency) and a strict lifecycle: `PENDING -> CONFIRMED -> COMPLETED` or `PENDING/CONFIRMED -> CANCELLED`. Stock changes happen only inside transactional confirm/cancel operations.
- OpenAPI 3 documentation served with Swagger UI.
- Docker Compose setup with PostgreSQL, persistent volume and health checks.
- Reproducible migrations and idempotent development seed.

## Stack

- Node.js LTS (tested with Node.js 24), npm
- TypeScript (`strict: true`), ESM (`NodeNext`)
- Express 5
- Prisma 6 + PostgreSQL 16
- Zod 4 validation
- Argon2id password hashing, JWT access tokens
- Helmet, CORS, `express-rate-limit`, body size limit
- OpenAPI 3 + Swagger UI
- Vitest + Supertest with real PostgreSQL integration tests
- Docker + Docker Compose

## Requirements

- Node.js 22+ (Node.js 24 recommended)
- npm 10+
- Docker and Docker Compose (for the containerized setup and tests database), or a local PostgreSQL 16 instance

## Quick start with Docker Compose

1. Copy the environment template and adjust values if needed:

   ```bash
   cp env.example .env
   ```

   The template `env.example` contains only fictitious placeholders. Never commit real secrets.

2. Start PostgreSQL and the API:

   ```bash
   docker compose up --build
   ```

   - API: `http://localhost:3000`
   - Health check: `http://localhost:3000/health`
   - Readiness check (includes PostgreSQL): `http://localhost:3000/health/ready`
   - Swagger UI: `http://localhost:3000/api/docs`
   - OpenAPI JSON: `http://localhost:3000/api/docs.json`

   If host port `5432` is already in use, override the published ports:

   ```bash
   POSTGRES_PORT=55432 API_PORT=3100 docker compose up --build
   ```

3. Apply migrations and seed demo data (run from the host with the environment configured):

   ```bash
   cp env.example .env
   # Set DATABASE_URL to match your published port, e.g. localhost:55432
   npm install
   npm run prisma:generate
   npm run prisma:deploy
   SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD='change-this-password-123' npm run prisma:seed
   ```

   The API container serves the built application and waits for PostgreSQL to become healthy before starting.

## Local development setup (without Docker for the API)

1. Install dependencies and generate the Prisma client:

   ```bash
   npm install
   npm run prisma:generate
   ```

2. Start PostgreSQL (for example with Docker Compose):

   ```bash
   docker compose up -d db
   ```

3. Copy the environment template and set values:

   ```bash
   cp env.example .env
   ```

4. Apply migrations:

   ```bash
   npm run prisma:deploy
   ```

   For creating a new migration during development:

   ```bash
   npm run prisma:migrate
   ```

5. Seed development data (optional, idempotent):

   ```bash
   SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD='change-this-password-123' npm run prisma:seed
   ```

   The seed requires `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` (minimum 12 characters); it has no default insecure password and refuses to run without them. Re-running it does not duplicate users, categories, products, customers or movements.

   Demo data created: one `ADMIN` user, category `Demo Category`, product `DEMO-001` with initial stock `25` registered through an `ENTRY` movement, and customer `demo-customer@example.com`.

6. Start the API:

   ```bash
   npm run dev
   ```

   For a production-style run:

   ```bash
   npm run build
   npm start
   ```

## Environment variables

The committed template is `env.example`; copy it to `.env` for local runs. The application validates all variables at startup with Zod and fails fast with a clear message listing invalid or missing variables (without printing secret values).

| Variable                 | Required | Default       | Description                                                                  |
| ------------------------ | -------- | ------------- | ---------------------------------------------------------------------------- |
| `NODE_ENV`               | no       | `development` | `development`, `test` or `production`                                        |
| `PORT`                   | no       | `3000`        | HTTP port                                                                    |
| `DATABASE_URL`           | yes      | —             | PostgreSQL URL (`postgres://` or `postgresql://`)                            |
| `JWT_ACCESS_SECRET`      | yes      | —             | Access token signing secret, minimum 32 characters                           |
| `JWT_ACCESS_EXPIRES_IN`  | no       | `15m`         | Access token lifetime, duration like `15m`, `1h` or `7d`                     |
| `REFRESH_TOKEN_TTL_DAYS` | no       | `7`           | Refresh token lifetime in days (1-365)                                       |
| `APP_CURRENCY`           | yes      | —             | ISO 4217 currency code (validated with `Intl.supportedValuesOf('currency')`) |
| `CORS_ORIGIN`            | yes      | —             | Comma-separated allowed origins or `*` (wildcard rejected in production)     |
| `RATE_LIMIT_WINDOW_MS`   | no       | `900000`      | Rate limit window in milliseconds for auth endpoints                         |
| `RATE_LIMIT_MAX`         | no       | `100`         | Max requests per window per IP for auth endpoints                            |
| `SEED_ADMIN_EMAIL`       | seed     | —             | Email for the seed `ADMIN` user                                              |
| `SEED_ADMIN_PASSWORD`    | seed     | —             | Password for the seed `ADMIN` user (minimum 12 characters)                   |
| `TEST_DATABASE_URL`      | tests    | see below     | Isolated test database URL; database name must end with `_test`              |

## Database migrations and seed

- Generate Prisma client: `npm run prisma:generate`
- Apply existing migrations: `npm run prisma:deploy`
- Create/apply a migration in development: `npm run prisma:migrate`
- Run seed: `npm run prisma:seed` (uses `tsx prisma/seed.ts` as configured in `package.json`)

Migrations live under `prisma/migrations/`. The initial migration includes database-level `CHECK` constraints for positive prices and non-negative stock quantities.

## Running tests

Tests use Vitest and Supertest against a real, isolated PostgreSQL database. The global test setup creates the test database when missing and resets it from migrations before every run.

1. Start PostgreSQL:

   ```bash
   docker compose up -d db
   ```

   If you use a custom published port (for example `POSTGRES_PORT=55432`), either export `TEST_DATABASE_URL` or pass it to the test command.

2. Run the full suite:

   ```bash
   npm test
   ```

   Default test database URL:
   `postgresql://commerce:commerce_dev_password@localhost:5432/commerce_api_test?schema=public`

   With a custom port:

   ```bash
   TEST_DATABASE_URL='postgresql://commerce:commerce_dev_password@localhost:55432/commerce_api_test?schema=public' npm test
   ```

   Test database names must contain only letters, digits and underscores and end with `_test`. Test files run sequentially because they share the isolated test database.

3. Quality checks:

   ```bash
   npm run typecheck
   npm run lint
   npm run format:check
   ```

## Available scripts

| Script                    | Purpose                                       |
| ------------------------- | --------------------------------------------- |
| `npm run dev`             | Start API in watch mode with `tsx`            |
| `npm run build`           | Compile TypeScript to `dist/`                 |
| `npm start`               | Run compiled API from `dist/server.js`        |
| `npm run typecheck`       | TypeScript strict type checking (no emit)     |
| `npm run lint`            | ESLint with TypeScript type-aware rules       |
| `npm run format`          | Format code and docs with Prettier            |
| `npm run format:check`    | Verify formatting                             |
| `npm test`                | Run all tests once                            |
| `npm run test:watch`      | Run tests in watch mode                       |
| `npm run prisma:generate` | Generate Prisma Client                        |
| `npm run prisma:migrate`  | Run `prisma migrate dev`                      |
| `npm run prisma:deploy`   | Apply migrations with `prisma migrate deploy` |
| `npm run prisma:seed`     | Execute the development seed                  |

## API overview

Base prefix: `/api/v1`. All responses are JSON.

- `GET /` returns service metadata (`name`, `version`, `apiVersion`) and links to documentation and health checks.
- Success envelope: `{ "success": true, "data": ... }`
- Paginated envelope: `{ "success": true, "data": [...], "meta": { "page", "limit", "total", "totalPages" } }`
- Error envelope: `{ "success": false, "error": { "code", "message", "details"? } }`

### Authentication

- `POST /api/v1/auth/register` — `ADMIN` only; creates a `STAFF` user; the `role` field is rejected.
- `POST /api/v1/auth/login` — public; returns an access token in the JSON body and sets the `HttpOnly`, `SameSite=Lax` (and `Secure` in production) `refresh_token` cookie scoped to `/api/v1/auth`.
- `POST /api/v1/auth/refresh` — public with the refresh cookie; rotates the refresh token and returns a new access token.
- `POST /api/v1/auth/logout` — authenticated; revokes the caller's refresh token and clears the cookie.
- `GET /api/v1/auth/me` — authenticated; returns the current sanitized user.

Send the access token as `Authorization: Bearer <token>`.

### Roles

- `ADMIN`: full administration of users, categories, products, inventory, customers and order state transitions.
- `STAFF`: read catalog/categories/customers/orders/inventory, create customers and orders, register manual inventory movements and list/view inventory movements. The `userId` filter on movement listing is restricted to `ADMIN`.

### Endpoint summary

| Area       | Endpoints                                                                                                                                                        |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth       | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`                                                             |
| Users      | `POST /users`, `GET /users`, `GET /users/:id`, `PATCH /users/:id`, `PATCH /users/:id/status` (no physical delete)                                                |
| Categories | `POST /categories`, `GET /categories`, `GET /categories/:id`, `PATCH /categories/:id`, `PATCH /categories/:id/status` (no physical delete)                       |
| Products   | `POST /products`, `GET /products`, `GET /products/:id`, `PATCH /products/:id`, `PATCH /products/:id/status` (no physical delete)                                 |
| Inventory  | `GET /inventory`, `GET /inventory/:productId`, `POST /inventory/movements`, `GET /inventory/movements`, `GET /inventory/movements/:id` (movements are immutable) |
| Customers  | `POST /customers`, `GET /customers`, `GET /customers/:id`, `PATCH /customers/:id` (no physical delete)                                                           |
| Orders     | `POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/confirm`, `POST /orders/:id/complete`, `POST /orders/:id/cancel`                             |
| Health     | `GET /health`, `GET /health/ready` (root-level)                                                                                                                  |

### Order lifecycle

- `PENDING -> CONFIRMED` (ADMIN): deducts stock for all items and creates `ORDER_OUT` movements in a single transaction; inactive products or insufficient stock reject the whole confirmation.
- `PENDING -> CANCELLED` (ADMIN): no stock changes.
- `CONFIRMED -> COMPLETED` (ADMIN): no stock changes.
- `CONFIRMED -> CANCELLED` (ADMIN): returns stock and creates `ORDER_RETURN` movements atomically.
- `COMPLETED` and `CANCELLED` are terminal states. Creating an order does not reserve or modify stock.

## API documentation

Swagger UI is available at `/api/docs` and the OpenAPI 3 document at `/api/docs.json`. It describes authentication (Bearer access token and refresh cookie), roles, request bodies, query parameters, response envelopes and error codes for every endpoint.

## Verification of AC coverage

The acceptance criteria `AC-001` through `AC-026` are mapped to automated tests in `tests/`; the acceptance matrix and final checks are recorded in the ODD tracking document `odd/tasks/commerce-api-v1.md`.

## Project structure

```text
prisma/                 Prisma schema, migrations and seed
src/
  config/               Environment validation and lazy Prisma client
  docs/                 OpenAPI document
  middlewares/          Authentication, authorization, validation, errors
  modules/              auth, users, categories, products, inventory, customers, orders
  shared/               Errors, HTTP helpers, pagination, security utilities
  app.ts                Express application factory
  server.ts             HTTP server bootstrap and graceful shutdown
tests/
  helpers/              Test database cleanup and auth/user helpers
  integration/          HTTP and PostgreSQL integration tests
  setup/                Vitest global setup and environment defaults
  unit/                 Unit tests
docs/                   Decisions and source review notes
odd/tasks/              ODD feature tracking
```
