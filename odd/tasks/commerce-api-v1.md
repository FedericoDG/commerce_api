# Commerce API v1.0 — Implementation

Source specification: `commerce-api-sdd-v1.0.md` (SDD v1.0) and `plan.md` (Technical Plan v1.0.0). Task breakdown: `task.md` (39 tasks).
Scope: REST/JSON commerce backend (auth, users, categories, products, inventory, customers, orders) on Node.js/TypeScript/Express/Prisma/PostgreSQL, with Docker, Swagger and tests; no frontend.
Status: in progress; T-001 verified.

## Specs

- **S1** — User instruction (verbatim): "En esta carpeta tengo tres archivos markdown: commerce-api-sdd-v1.0.md (la especificación), plan.md y task.md. Quiero que los leas y comiences con "T-001". Todo debe estar hecho en inglés, los comentarios, el nombre de las variables, etc. Conmigo comunícate en español, pero lo referido al código hazlo en inglés. Lee los archivos antes de todo. Si tienes dudas me preguntas."
- **S2** — "No agregar features fuera de la SDD. Si una decisión de implementación exige cambiar comportamiento funcional, detenerse y proponer una nueva versión de la SDD antes de codificarla." (plan §12)
- **S3** — "Usar TypeScript strict y mantener el alcance de la SDD v1.0." (task.md)
- **S4** — "No inventar requisitos. Si aparece una contradicción con la SDD, detenerse y documentarla." (task.md)
- **S5** — "Las reglas de negocio deberán utilizar códigos de error estables, independientes del texto del mensaje." (SDD §8); error envelope example code `"INSUFFICIENT_STOCK"`, message `"Insufficient stock for product"`.
- **S6** — "No incluir secretos reales en archivos, commits, logs ni ejemplos." (task.md)
- **S7** — "Cada tarea debe terminar con cambios compilables y pruebas relevantes." and each task may be marked `[x]` only after its verification commands run (task.md).
- **S8** — All 26 acceptance criteria AC-001..AC-026 (SDD §10) must have reproducible test evidence; the complete reviewed list is in `docs/source-review.md` §7.
- **S9** — All business rules RB-001..RB-008 and confirmed HTTP contract/envelopes are recorded in `docs/source-review.md` §§4-6; decisions and proposed defaults are recorded in §9-§10.
- **S10** — Audit access (user decision, verbatim): "Lo que vos recomiendes, que te parezca más lógico. Pero hagas lo que hagas, corrige la especificación así esa contradicción desaparece." Applied: ADMIN/STAFF may list and view inventory movements, `userId` filter ADMIN only; SDD §2 corrected to match §6.5.
- **S11** — Refresh token transport (user decision, verbatim): "Cookie HttpOnly (recomendado)".
- **S12** — Registration/role decision (user decision, verbatim): "Register crea STAFF; /users acepta role".
- **S13** — Seed admin decision (user decision, verbatim): "Env vars SEED_ADMIN_EMAIL/PASSWORD".

## Tasks

| ID    | Spec  | Task                                                                                           | Route  | Commit  |
| ----- | ----- | ---------------------------------------------------------------------------------------------- | ------ | ------- |
| T-001 | S1,S4 | Review source documents; record decisions and doubts in `docs/source-review.md`                | inline | 5018d9c |
| T-002 | S7    | Initialize Node.js project and Git; `.gitignore`, scripts, base structure                      | inline | 5018d9c |
| T-003 | S3,S7 | Configure TypeScript strict, ESLint, Prettier; `typecheck`, `lint`, `format:check`             | inline | 740466f |
| T-004 | S7    | Install runtime and dev dependencies; document Vitest or Jest                                  | inline | 1ff204a |
| T-005 | S3,S7 | Environment configuration `env.example` and `src/config/env.ts` with Zod                       | inline | af9716a |
| T-006 | S7    | Dockerfile, `docker-compose.yml`, PostgreSQL volume and health checks                          | inline | df82382 |
| T-007 | S7    | Prisma schema, enums, models, relations, indexes and first migration                           | inline | 0ce4424 |
| T-008 | S5,S7 | Minimal Express app, middlewares, health check, not-found and error handler                    | inline | b27df3d |
| T-009 | S7    | Test infrastructure with isolated PostgreSQL and helpers                                       | inline | ddd7b1d |
| T-010 | S5,S7 | Typed application errors mapped to SDD JSON error contract                                     | inline | 2e92f11 |
| T-011 | S3,S7 | Reusable Zod validation middleware rejecting unknown write fields                              | inline | fb32754 |
| T-012 | S7    | Shared pagination and filter parsing with max 100 and sort whitelist                           | inline | f609a91 |
| T-013 | S7    | Common HTTP security: CORS, Helmet, body limit, auth rate limit, no prod stack traces          | inline | 5c0998b |
| T-014 | S7    | Password hashing and verification with Argon2id                                                | inline | pending |
| T-015 | S5,S8 | Administrative register (ADMIN only) and public login; AC-001..AC-005                          | inline | pending |
| T-016 | S7    | Access token signing/verification and `authenticate` middleware                                | inline | pending |
| T-017 | S7,S8 | Refresh token rotation, hashes, expiry, family and reuse detection; AC-006                     | inline | pending |
| T-018 | S7    | Logout and `GET /auth/me`                                                                      | inline | pending |
| T-019 | S7    | Role authorization middleware ADMIN/STAFF                                                      | inline | pending |
| T-020 | S7,S8 | User administration endpoints; prevent last active ADMIN deactivation; AC-024, RB-001          | inline | pending |
| T-021 | S7    | Categories CRUD/deactivation, case-insensitive uniqueness, inactive category rule              | inline | pending |
| T-022 | S8    | Products CRUD/deactivation, SKU normalization, filters, pagination, stock zero; AC-007..AC-010 | inline | pending |
| T-023 | S7    | Inventory queries `GET /inventory` and `GET /inventory/:productId`                             | inline | pending |
| T-024 | S7,S8 | Manual inventory movements ENTRY/EXIT with reason and atomic stock update; AC-011..AC-013      | inline | pending |
| T-025 | S7    | Movement audit listing/detail with filters and immutability                                    | inline | pending |
| T-026 | S7    | Customer create/list/detail/update with non-unique email, no delete                            | inline | pending |
| T-027 | S7,S8 | Create order PENDING with snapshots and backend-calculated amounts; AC-014..AC-016             | inline | pending |
| T-028 | S7    | List/detail orders with filters, pagination and sortOrder                                      | inline | pending |
| T-029 | S7,S8 | Confirm order transactionally with ORDER_OUT movements; AC-017..AC-019, AC-022, AC-023         | inline | pending |
| T-030 | S7    | Complete order CONFIRMED -> COMPLETED without stock change                                     | inline | pending |
| T-031 | S7,S8 | Cancel order PENDING/CONFIRMED with ORDER_RETURN for confirmed; AC-020, AC-021                 | inline | pending |
| T-032 | S7,S8 | OpenAPI documentation and Swagger UI; AC-025                                                   | inline | pending |
| T-033 | S7    | Reproducible development seed with secure ADMIN                                                | inline | pending |
| T-034 | S7    | README in English with setup, env, Docker, migrations, seed, tests, Swagger                    | inline | pending |
| T-035 | S8    | Acceptance matrix mapping AC-001..AC-026 to tests                                              | inline | pending |
| T-036 | S8    | Concurrency and atomicity tests; AC-018, AC-022, AC-023                                        | inline | pending |
| T-037 | S7    | Security review checklist                                                                      | inline | pending |
| T-038 | S8    | Docker from-scratch verification; AC-026 and DoD                                               | inline | pending |
| T-039 | S7    | Portfolio repository review (names, commits, README, no secrets)                               | inline | pending |

## Decisions applied

- **S14** (user decision, verbatim): "Crear env.example (sin punto)" — the committed environment template is `env.example` instead of `.env.example`; recorded as D-005 in `docs/decisions.md`.

## Log

- **L1** — User request (verbatim): "En esta carpeta tengo tres archivos markdown: commerce-api-sdd-v1.0.md (la especificación), plan.md y task.md. Quiero que los leas y comiences con "T-001". Todo debe estar hecho en inglés, los comentarios, el nombre de las variables, etc. Conmigo comunícate en español, pero lo referido al código hazlo en inglés. Lee los archivos antes de todo. Si tienes dudas me preguntas."
- **L2** — T-001 completed: SDD v1.0, `plan.md` and `task.md` read in full; confirmed decisions and doubts D-01..D-15 recorded in `docs/source-review.md` (English); `task.md` T-001 marked `[x]` and counter updated to 1/39.
- **L3** — User answers: D-01 audit access: "Lo que vos recomiendes, que te parezca más lógico. Pero hagas lo que hagas, corrige la especificación así esa contradicción desaparece." → chose ADMIN/STAFF list/detail with `userId` filter ADMIN-only (SDD §6.5) and corrected SDD §2. D-02: "Cookie HttpOnly (recomendado)". D-03: "Register crea STAFF; /users acepta role". D-04: "Env vars SEED_ADMIN_EMAIL/PASSWORD".
- **L4** — T-002 completed: `package.json` (ESM, build/start/dev scripts), `.gitignore`, base directory structure; `npm install` succeeded with `package-lock.json`; Git initialized on branch `feat/commerce-api-v1`; first commit `5018d9c` "chore: initialize commerce-api project" without artifacts or secrets; `task.md` T-002 marked `[x]` (2/39).
- **L5** — T-003 completed: `tsconfig.json` (strict, NodeNext, noEmit), `tsconfig.build.json`, `eslint.config.js` (typescript-eslint recommendedTypeChecked + prettier), `.prettierrc.json`, `.prettierignore`; scripts `typecheck`, `lint`, `format`, `format:check`; all three verified on the empty project (exit 0); commit `740466f`.
- **L6** — T-004 completed: installed Express 5.3, Zod 4.6, Helmet 9, CORS 2.8, express-rate-limit 8.7, cookie-parser, jsonwebtoken 9, argon2 0.45, dotenv, swagger-ui-express, Prisma 6.19.3 (CLI + client); dev deps Vitest 5.1.2, Supertest 7.3, tsx, types; `allowScripts` approvals and `@scarf/scarf` denial recorded in `package.json`; test runner choice documented in `docs/decisions.md`; added `test`, `test:watch`, `prisma:generate`, `prisma:migrate`, `prisma:deploy` scripts; `npm ci` reproducible install verified, dependency imports verified (Prisma client generation pending T-007), argon2id hash verified; typecheck/lint/format:check pass; `npm audit --omit=dev` clean (dev-only Prisma CLI advisories documented).
- **L7** — T-005 completed: `src/config/env.ts` with Zod validation (DATABASE_URL PostgreSQL protocol, JWT secret >=32, JWT duration, refresh TTL days, ISO 4217 currency via `Intl.supportedValuesOf('currency')`, comma-separated CORS origins with production wildcard rejection, rate limits, optional seed admin vars, defaults, `getEnv()`/`parseEnv`/`resetEnvCache`); unit tests `tests/unit/config/env.test.ts` (5 passing); template file `env.example` per user decision (safety policy blocked `.env.example`); typecheck/lint/format:check pass; commit `af9716a`.
- **L8** — T-006 completed: `Dockerfile` multi-stage (node:24-bookworm-slim, npm ci, tsc build, prune, openssl runtime, non-root node user), `docker-compose.yml` (postgres:16-alpine with volume + pg_isready healthcheck, api built with `depends_on: condition: service_healthy`, healthcheck against `/health`), `.dockerignore`, bootstrap `src/server.ts`; verified `POSTGRES_PORT=55432 API_PORT=3100 docker compose up -d --build` → DB healthy, `pg_isready` accepting, `/health` returned `{"success":true,"data":{"status":"ok"}}`, then `docker compose down -v`; commit `df82382`.
- **L9** — T-007 completed inline by parent: `prisma/schema.prisma` (enums UserRole/OrderStatus/InventoryMovementType; UUID ids; Decimal(12,2); RefreshToken familyId/replacedByTokenId self-relation; Category normalizedName unique; OrderItem snapshots and unique order/product; InventoryMovement immutable model; FKs Restrict/SetNull; indexes per plan); migration `prisma/migrations/20261227232604_init/migration.sql` with 9 CHECK constraints; verified `prisma migrate deploy` on an empty PostgreSQL (Docker db service on port 55432) → 8 domain tables + `_prisma_migrations`, 9 check constraints, `@prisma/client` SELECT 1 OK, `prisma generate` OK; Dockerfile build stage copies prisma and runs `npx prisma generate`; typecheck/lint/format/build pass; commit `0ce4424`.
- **L10** — Delegation incident: `gentle-ai-worker` background task for T-007 failed before any edits with provider error `ModelDeprecated` (model muse-spark-1.3-contributor); worker unavailable, parent completed T-007 inline; no changes made by the failed worker.
- **L11** — T-008 completed: `src/app.ts` (`createApp`: Helmet, CORS from env with credentials, cookie parser, JSON body limit 100kb, `GET /health`, `GET /health/ready` with PostgreSQL check returning 503 `DATABASE_UNAVAILABLE` on failure), `src/server.ts` (fail-fast env validation, graceful shutdown), `src/config/database.ts` (lazy Prisma client, readiness check, disconnect), `src/middlewares/not-found.ts`, `src/middlewares/error-handler.ts` (404 `NOT_FOUND`, malformed JSON 400 `VALIDATION_ERROR`, HttpErrorLike mapping, unknown 500 `INTERNAL_ERROR` with no stack/details); tests `tests/integration/health.test.ts`; verified typecheck/lint/format, 9 tests passing, invalid env exits 1 with clear message, valid env server listens and `/health` returns success envelope; commit `b27df3d`.
- **L12** — T-009 completed: vitest config with `globalSetup`/`setupFiles` and sequential files; `tests/setup/test-env.ts` resolves `TEST_DATABASE_URL` (default `commerce_api_test`, guard requires `_test` suffix), `setup-env.ts` sets test defaults, `global-setup.ts` creates missing test DB via maintenance PrismaClient and runs `prisma migrate reset --force --skip-seed --skip-generate`; helpers `resetDatabase()` (TRUNCATE all domain tables) and `createTestUser()`/`getTestAccessToken()` (argon2id hash, JWT claims `sub`/`role`); smoke test `tests/integration/database-smoke.test.ts`; `env.example` documents `TEST_DATABASE_URL`; documented in `docs/decisions.md` D-006; verified `TEST_DATABASE_URL=postgresql://commerce:commerce_dev_password@localhost:55432/commerce_api_test?schema=public npx vitest run` → 3 files, 11 tests passing; commit `ddd7b1d`.
- **L13** — T-010 completed: `AppError` base + `ValidationError` (400 VALIDATION_ERROR), `AuthenticationError` (401 UNAUTHORIZED, code override for INVALID_CREDENTIALS), `AuthorizationError` (403 FORBIDDEN), `NotFoundError` (404 NOT_FOUND), `ConflictError` (409 CONFLICT), `BusinessRuleError` (422, stable code override e.g. INSUFFICIENT_STOCK); error handler maps `AppError` to SDD envelope `{success:false,error:{code,message,details?}}`, keeps malformed-JSON 400 and unknown 500 without stack/details; unit tests `tests/unit/shared/errors.test.ts` and HTTP contract tests `tests/integration/error-handler.test.ts`; verified typecheck/lint/format and 5 test files / 23 tests passing against isolated test DB; commit `2e92f11`.
- **L14** — T-011 completed: `src/middlewares/validate.ts` with `validate({ body, params, query })` using Zod schemas; plain object body schemas are enforced strict to reject unknown fields; issues from all sources collected as safe details `{ issues: [{ source, path, message, code }] }` → 400 `VALIDATION_ERROR`; parsed data stored per request and read with `getValidated<Body, Params, Query>(request)`; tests `tests/integration/validate.test.ts`; verified typecheck/lint/format and 26 tests passing; commit `fb32754`.
- **L15** — T-012 completed: `src/shared/pagination/index.ts` with `paginationQuerySchema` (page default 1, limit default 20, max 100), `parsePagination` throwing `ValidationError` with safe query issues, `getPaginationWindow`, `buildPaginationMeta`, `createSortQuerySchema` whitelist factory and `parseSort`; tests `tests/unit/shared/pagination.test.ts` (defaults, boundaries 1/100, rejection 0/101, whitelist sort fields/order); full suite passing; commit `f609a91`.
- **L16** — T-013 completed: `src/shared/security/rate-limit.ts` `createAuthRateLimiter` from env (`RATE_LIMIT_WINDOW_MS`/`RATE_LIMIT_MAX`, 429 `RATE_LIMITED` envelope, standard headers, legacy off) mounted at `/api/v1/auth`; Helmet/CORS(env origins, credentials)/100kb JSON limit in app; error handler maps oversized bodies to 413 `PAYLOAD_TOO_LARGE` envelope; tests `tests/integration/security.test.ts` (Helmet, allowed/disallowed CORS, 413, 429, production errors without stack/internal message); 8 files / 37 tests passing; commit `5c0998b`.
