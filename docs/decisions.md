# Technical Decisions

## D-001 — Test runner: Vitest

**Decision:** Use Vitest for unit and integration tests, with Supertest for HTTP-level tests and a real PostgreSQL database for integration and concurrency tests (per `plan.md` §9).

**Rationale:**

- Native TypeScript and ESM support without extra transform configuration, matching the project's ESM + TypeScript strict setup.
- Fast watch mode and per-file isolation suitable for database-backed suites.
- Compatible with Supertest and standard Node.js `fetch`-free HTTP assertions.
- Jest is the documented alternative; choosing one avoids a mixed setup.

**Consequences:**

- Test files follow the `tests/**/*.test.ts` pattern defined in `vitest.config.ts`.
- Database-backed tests are responsible for their own isolated schema/cleanup helpers (T-009).

## D-002 — Prisma pinned to 6.19.x

**Decision:** Use Prisma and `@prisma/client` version `6.19.x` with the classic `prisma-client-js` generator.

**Rationale:**

- Stable, well-documented `schema.prisma` + `DATABASE_URL` workflow and generated client compatible with the planned repository/service layer.
- Prisma 7+ introduces breaking configuration changes (driver adapters, `prisma.config.ts`); pinning the major line keeps the setup reproducible during v1.0 implementation. Upgrades can be handled separately.

**Consequences:**

- `npm install` is reproducible through `package-lock.json`.
- Required install scripts for `prisma`, `@prisma/client`, `@prisma/engines`, `argon2` and `esbuild` are explicitly approved in `package.json` (`allowScripts`); `@scarf/scarf` telemetry postinstall is denied.
- `npm audit --omit=dev` is clean; `npm audit` reports high-severity dev-only advisories in Prisma 6's CLI dependency tree (`@prisma/config` via `deepmerge-ts`/`effect`). They affect schema/config parsing run by developers, not the runtime API surface; the fix requires a breaking Prisma major upgrade (8.x) and is deferred out of v1.0 scope (revisit in security review T-037).

## D-003 — ESM module system

**Decision:** Use Node.js ESM (`"type": "module"`) with TypeScript `module`/`moduleResolution` set to `NodeNext`.

**Rationale:**

- Modern Node.js runtime behavior and direct compatibility with Vitest, `tsx` and current dependencies.
- Single module system across source, tests and tooling.

**Consequences:**

- Relative imports in TypeScript source use `.js` extensions as required by `NodeNext`.

## D-004 — Dependency and configuration baseline

**Decision:** Runtime dependencies include Express 5, Zod 4, Helmet, CORS, `express-rate-limit`, `cookie-parser`, `jsonwebtoken`, `argon2`, `dotenv`, `swagger-ui-express` and `@prisma/client`. Development tooling includes TypeScript, ESLint, Prettier, `tsx`, Vitest, Supertest and Prisma CLI.

**Rationale:** Covers authentication, validation, HTTP security, database access, API docs and tests defined in the SDD and `plan.md` without adding out-of-scope infrastructure (no Redis, queues, NestJS or frontend).

## D-005 — Environment template file name: `env.example`

**Decision:** The committed environment template is named `env.example` (without a leading dot) and users copy it to `.env`.

**Rationale:** The Gentle Shell safety policy blocked writing to the sensitive path `.env.example`. The user explicitly approved using `env.example` instead. The contents are only fictitious placeholders and comments, with no real credentials or secrets.

**Consequences:**

- `env.example` documents all environment variables; `.env` remains gitignored.
- Documentation and setup instructions reference `env.example` as the template source.

## D-006 — Isolated PostgreSQL test database

**Decision:** Integration tests run against a dedicated database (`commerce_api_test` by default) resolved from `TEST_DATABASE_URL`. `tests/setup/global-setup.ts` creates the database when missing and resets it with `prisma migrate reset --force --skip-seed --skip-generate`; `tests/setup/setup-env.ts` provides test environment defaults. Helpers live in `tests/helpers/database.ts` (`resetDatabase`) and `tests/helpers/auth.ts` (`createTestUser`, `getTestAccessToken`).

**Rationale:** `plan.md` §9 requires an isolated database migrated from scratch and reset deterministically. The setup rejects database names that do not end with `_test` to prevent touching development data.

**Consequences:**

- `npm test` requires a reachable PostgreSQL instance (the Compose `db` service); pass `TEST_DATABASE_URL` when the host port differs, e.g. `POSTGRES_PORT=55432`.
- Test files run sequentially (`fileParallelism: false`) because they share the single test database.
- Test access tokens use claims `sub` (user id) and `role`.
