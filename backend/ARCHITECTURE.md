# Backend Architecture

## Scope

This document explains how the Seed-Test API backend is put together. It states structure and rationale only. Numbers (limits, test counts, warning counts) live in code and are not copied here; each section points to its source of truth.

For project overview, CI, Docker, setup, commands, code comments, and ESLint rules see `root/AGENTS.md`.
For layering, input validation, rate limiting, and test runners in brief see `backend/AGENTS.md`.
Route contracts: `docs/api-reference.md`.

## Design Principles

Three rules govern every change to the backend:

1. **Requests flow through exactly one path**: `route → validate → controller → service → DB`. No shortcuts. No business logic in routes or controllers.
2. **All external input is untrusted** — every mutating request is validated against a Zod schema that strips unknown keys. Every query parameter is checked for MongoDB operator injection.
3. **Types are first-class** — no `any` in production code. Backend-only types are collected in `src/types/` by responsibility; shared models come from `@seed-test/shared`.

## Request Pipeline

### Global Middleware Stack

Every API request passes through the middleware registered in `server.ts`, in this order (read the file for the exact options): security headers (`helmet`), CORS, body parsers, input sanitising and rejection of dangerous query params, session (MongoStore), passport, HTTP logging, the global rate limiter, an origin guard (CSRF defence), then the `/api/v1` router. The API is mounted under `/api/v1` on one versioned parent router so a later `/api/v2` can run beside it.

### Per-Route Stack Pattern

Every private endpoint follows this pattern:

```
route → isAuthenticated → [rateLimiter] → validate(schema) → controller → [authorize*]
```

`validate()` is a factory function that wraps a Zod schema. On success it **replaces** `req.body` with the parsed result (strip-unknown-keys semantics). On failure it returns 400 with field-level error details. Controllers and services always receive a safely-typed body — `any` never escapes the schema layer.

### Authorization Patterns

Authorization is not baked into `isAuthenticated` (which only checks session validity). Instead, the `authorize.ts` module provides composable guards that resolve a resource to its repository and check ownership or workgroup membership:

| Guard | Resolution Path | Purpose |
|-------|-----------------|---------|
| `authorizeRepo(id, opts)` | URL param → repository | Read/write ownership + workgroup membership |
| `authorizeByStory(id, opts)` | Story ID → parent repository | Same, but resource is identified indirectly |
| `authorizeByReport(id, opts)` | Report doc → storyId → repository | Report-level access (handles 3 report types) |
| `authorizeByIssueKey(id)` | Jira/GitHub issue key → story → repository | External system lookup |

All guards share the same logic: owner → always allowed; workgroup member → allowed with optional `requireEdit` flag; non-member → 403.

### Rate Limiting Strategy

Limiter definitions are the source of truth; their values are not copied here (see `backend/AGENTS.md` for where each one lives). Three tiers: a global limiter on all API routes (anti-abuse), a stricter `authLimiter` on authentication routes (brute-force protection, defined inside `user.routes.ts` and applied per route), and a limiter on the log endpoint (prevents log flooding).

## Layered Structure

The backend enforces a strict layer separation. Dependencies only flow inward: `routes → controllers → services → database`.

### `routes/` — URL registration only

Express Router instances. Their sole responsibility is: register routes, wire middleware in declaration order, export a single `default` router. Zero business logic. They import controllers and middleware by reference — never by calling service functions directly.

`server.ts` mounts each router under `/api/v1`; nested routers (groups, members, files, background) use `mergeParams`. List the routers with `ls backend/src/routes`.

### `controllers/` — HTTP request/response

Thin handlers. They receive typed request objects (body already parsed by `validate()`), call exactly one service function, and return a JSON response with the correct status code. Controllers never query MongoDB directly. They forward all errors to Express's error handler via `next(error)`.

### `services/` — business logic

The only layer that queries MongoDB directly, always through `dbFor()` (see Database Access Pattern). This layer contains all domain logic: repository CRUD, story management, encryption/decryption, feature-file generation, external API calls (Jira, XRay, GitHub), and test execution orchestration.

Services never receive Express `Request`/`Response` objects. They receive plain data and return plain data. This makes them fully testable without mocking HTTP.

### Input contracts — `shared/src/schemas/`

Zod v4 object schemas are the single source of truth for input validation. They live in the `shared` package (`shared/src/schemas/*.schemas.ts`), not in the backend, so the frontend can reuse them. Each file corresponds to a domain feature (e.g. `story.schemas.ts`); cross-feature schemas (`stepTypeSchema`, `stepDefinitionSchema`, `multipleScenarioSchema`) are in `shared.schemas.ts`. See `docs/shared-models.md`.

Schemas follow a naming convention: `createXxxSchema`, `updateXxxSchema`, `xxxIdSchema`. Named exports only. The `validate()` middleware factory is consumed by routes, not services.

## Shared Models & Type System

The `@seed-test/shared` package (path alias in `backend/tsconfig.json`, resolving to `shared/dist`; Vitest resolves to `shared/src`) contains the domain models and schemas shared between frontend and backend: `Story`, `Block`, `Scenario`, `StepType`, `Repository`, `User`, etc. Backend services import these — never define their own — so frontend and backend agree on the domain shape.

MongoDB-specific types (`.Doc` variants with `ObjectId`) live in `src/types/mongo.types.ts` as a separate layer. `oid()` in `utils/validation.ts` converts string IDs to `ObjectId` safely.

## Encryption Architecture

### AES-256-GCM (`helpers/cryptoHelper.ts`)

One scheme for all secrets stored in the database: AI API keys (`ai.service.ts`) and Jira/XRay credentials (`externalAccount.service.ts`). GCM provides confidentiality and integrity. Output format is `nonce:encrypted:authTag` (all hex). The owner id is passed as additional authenticated data, so a ciphertext copied onto another record fails to decrypt. `decrypt()` returns `null` on tampered data — never throws.

The key derives from `ENCRYPTION_SECRET` (hex, validated at startup by `config.ts`).

### Legacy 1.x Jira passwords

1.x stored Jira passwords with AES-256-CCM keyed from `JIRA_SECRET` + `JIRA_SALT`. Those two variables are read only by migration `004-jira-password-gcm.ts`, which re-encrypts them once with `cryptoHelper`. Runtime code never uses the legacy scheme.

### Configuration Validation

`config.ts` uses a Zod schema to validate every environment variable at startup. It aggregates **all** validation errors — not just the first — producing a clear startup error message. Missing required variables cause `process.exit(1)`. The required variables and the `SESSION_SECRET` rule are listed in `root/AGENTS.md` (Environment).

Validated values are cached in `validatedConfig.value` on first access. Dependent modules (`cryptoHelper`, `externalAccount`) read it through a lazy getter, which triggers validation if it has not run yet.

## Database Access Pattern

### Connection Management

`database/DbConnector.ts` implements a module-level singleton. `establishConnection()` creates the `MongoClient` and keeps both the `Db` and the raw `client` for lifecycle management (graceful shutdown in `server.ts`).

Services obtain a `Db` only through `dbFor()` in `database/db.ts`. Without arguments it returns the shared connection; inside a transaction the caller passes the transaction client, and must still pass `{ session }` on each operation.

### Collections

Collection names are constants in `database/collections.ts` (`COLLECTIONS`). Never write a collection name as a literal. Legacy casing is frozen on purpose; the file explains why.

### Migrations

Schema and data upgrades live in `database/migrations/` (numbered files registered in `index.ts`) and are run by `database/migrate.ts`. Add a migration when stored data must change shape.

### Transactions

Used where several writes must be atomic (for example re-import in `import-export.service.ts`, block creation in `block.service.ts`). They need a replica set; the compose files and the integration tests start MongoDB as one. The backend falls back to non-transactional writes on a standalone server (see `root/AGENTS.md`).

## Domain Services

Services added after the `serverRouter/` removal are grouped by their external integration surface:

### Test Execution Domain

**`test-runner.service.ts`** (in `testing/`): Orchestrates Cucumber-based test execution. Accepts a feature file path, browser preference, and mode (scenario/feature/group), then spawns Cucumber with the appropriate world (Playwright or Selenium). Produces JSON reports consumed by `report.service.ts`.

**`feature-file.service.ts`**: Generates Gherkin feature files from story/block data structures. Also parses feature file ZIPs for import. Uses `AdmZip` for archive operations.

**`report.service.ts`**: Manages test reports. Creates self-contained HTML reports via `tolkira` (its `cucumber-html-reporter` compatibility shim). Enforces `MAX_SAVED_REPORTS` and `REPORT_DELETATION_TIME` limits. Stores reports in MongoDB, handles three report types (StoryReport, ScenarioReport, GroupReport).

### External Integration Domain

**`externalSync.service.ts`**: Bidirectional sync between Jira, XRay, GitHub, and the database. Resolves external issue keys to internal story IDs, creates stories from external metadata, pushes feature files to Jira XRay.

**`xray.service.ts`**: XRay REST API client (`/rest/raven/1.0/api/`). Creates/deletes test steps, records test runs, fetches run summaries.

**`ai.service.ts`**: AI-driven test scenario generation. Dynamically imports `@seed-test/ai-parser` (optional module: self-hosters without it get `available: false` from `GET /api/v1/ai/available` and the AI features stay disabled). Uses `JobQueue` for async processing. Decrypts stored API keys from repository documents, calls the parser, persists suggestions as story-level data.

### Collaboration Domain

**`workgroup.service.ts`**: Repository-level collaboration. Defines workgroups with an owner and members (with `canEdit` flag). Integrates tightly with `authorizeRepo()` middleware for granular access control.

**`import-export.service.ts`**: Full project export (ZIP of stories, blocks, groups, repository) and re-import with transactional ID-mapping to preserve cross-references.

### Core Domain

**`story.service.ts`, `repository.service.ts`, `block.service.ts`, `user.service.ts`**: Core CRUD operations for the primary domain entities. These services grew organically from the old `serverRouter/` architecture and follow the same pattern: each function performs a single MongoDB operation or composes a small number of operations.

**`step-type.service.ts`**: Fetches step type definitions from the database. Only one function (`showSteptypes`) — reflects the domain's simplicity. StepTypes are seeded via `database/stepTypes.ts` and managed by the frontend.

**`file.service.ts`**: Handles file uploads and storage. Uses MongoDB GridFS for binary data. Provides download endpoints for test assets.

**`sanity.service.ts` / `sanity.controller.ts`**: Sanity check used by CI to verify system readiness. `/api/v1/sanity/...` executes a minimal story against a repository to confirm the system is operational; see `docs/api-reference.md` for the route and `sanity.routes.ts` for its auth.

**`github.service.ts` / `jira.service.ts`**: Controller layers for GitHub and Jira integration. Defer to `externalSync.service.ts` and `xray.service.ts` for actual API calls. Handle OAuth callback routing and credential storage.

## Testing Strategy

### Unit Tests (Vitest)

Every service, controller, middleware, helper, schema, and utility has a colocated `.spec.ts` file. Run them with `npm test`; the count is not recorded here.

**Mocking Pattern**: `vi.hoisted()` + `vi.mock()` for ESM-safe mocking. The database (`DbConnector.js`) is the primary mock target — services are tested with a mock `Db` returning predictable documents. Controllers are tested with `createReq()`/`createRes()` helpers rather than full supertest fixtures.

Service unit tests mock `database/db.js` (`dbFor()`) or `DbConnector.getConnection()` to return a pre-configured mock DB. This keeps tests fast (no container runtime required) while exercising actual service logic.

### Integration Tests (Testcontainers)

Integration tests live in `src/integration/` (`*.itest.ts`) and run against a real MongoDB instance started by Testcontainers (`npm run test:integration`).

**Setup Pattern**: Each test file calls `tryCreateClient()` in its own `beforeAll`, then uses the returned `{client, db, container}` to seed test data and exercise the middleware chain against real databases.

The redirect trick: each test file mocks `../database/DbConnector.js` so `getConnection()` returns the Testcontainers database handle. Because services obtain their `Db` through `dbFor()` (which falls back to `getConnection()`), this single mock redirects the application to the test database without touching production code.

**MongoDB Container**: Runs a pinned `mongo` image (see the setup helper) on a random mapped host port, configured as a replica set so transactions work. `createClient()` uses `directConnection=true` with an explicit host:port, so a test cannot reach a real database by accident.

**Skip Strategy**: `tryCreateClient()` catches setup errors and returns `null` if Docker is unavailable. Tests check for null and skip early (via `it.skip` or guard clause in `beforeAll`). A clear `SKIP_MESSAGE` explains the requirement.

### End-to-End Tests (Cucumber)

`npm run exec-test` runs `.feature` files through Cucumber with Playwright or Selenium step definitions. Produces structured JSON reports. Used for CI verification and manual test execution. The runner service (`testing/test-runner.service.ts`) manages browser selection, window size, and emulator configuration.

## Adding a New Endpoint (Workflow)

The pattern for adding a new API endpoint follows the layer discipline:

1. **Schema** in `shared/src/schemas/`: Define the Zod schema (e.g. `createItemSchema`, `updateItemSchema`). Use named exports; rebuild `shared`.
2. **Service** in `services/`: Implement the business logic. Receive plain data, return plain data. Use `AppError` for domain errors.
3. **Controller** in `controllers/`: Thin wrapper — call service, set status code, return JSON.
4. **Route** in `routes/`: Register the route with middleware chain: `isAuthenticated → validate(schema) → controller`. Add per-route rate limiter if auth-sensitive, and mount new routers under the `/api/v1` parent in `server.ts`.
5. **Unit test**: Colocated `.spec.ts` with `vi.hoisted()` + `vi.mock()` in a `vi.hoisted()` block.
6. **Integration test**: `*.itest.ts` in `integration/` — seed data via `setup.ts` helpers, `tryCreateClient()`, mock `DbConnector`.

