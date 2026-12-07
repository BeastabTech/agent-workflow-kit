# __APP_NAME__

API starter on plain Express 5: Prisma 5, PostgreSQL 16, Redis 7 (optional), JWT login with access and refresh tokens, signed-in devices, users with two roles. Optional Next.js frontend that signs in against it.

The same API as the agent-workflow-kit NestJS starter (same routes, answers, database, Docker setup and frontend), written without decorators or dependency injection: every request path can be read top to bottom and stepped through in a debugger.

## Start

Needs Node 20.12 or newer and Docker.

```bash
npm run setup         # env file, Postgres + Redis in Docker, install, migrate, demo users
npm run dev:backend   # API with reload on http://localhost:3000/v1, docs on /docs
```

Demo users (password `Password123!`): `admin@example.com` (ADMIN), `user@example.com` (USER).

Everything in Docker instead (API, and the web app when the project has one): `npm run docker:full`. The API image runs with `NODE_ENV=production`, so the development master password is off there.

## Debugging

- **VS Code:** open the project folder, Run and Debug, pick **API (breakpoints in backend/src)**. Put a breakpoint in a controller (`backend/src/modules/*/*.controller.ts`) and call the route.
- **Any debugger:** `npm --prefix backend run start:debug`, then attach to port 9229.
- **One test:** open a spec, pick **Unit test of the open file**.
- **Follow one request:** every answer has an `x-request-id` header, and the log line of that request carries the same id. A 500 is logged with its stack and the id.

## Commands

| Command | What it does |
|---|---|
| `npm run check` | Backend: type check, "every file has a spec" and "no file over 200 lines" checks, unit tests. Frontend, if present: types still match `backend/openapi.json`, type check, tests |
| `npm run test:e2e` | Real HTTP requests against the app and a separate test database |
| `npm --prefix backend run db:migrate:dev <name>` | New migration after editing `src/common-libs/prisma/schema.prisma` |
| `docker compose down` | Stop Postgres and Redis (`-v` also deletes their data) |

## Working with an agent

`AGENTS.md` (and `CLAUDE.md`, which loads it) holds the short rules; `backend/docs/HOW_WE_BUILD.md` holds the full way of working. The flow: the agent reads the code, asks with two or three options, writes a plan, waits for your yes, then builds one slice at a time, test first.

| Command | Use it to |
|---|---|
| `/feature <idea>` | start: questions, options with a recommendation, then the plan in `.agents/PLAN.md` |
| `/build` | build the next slice of the approved plan, spec first, then stop |
| `/change <new requirement>` | see what it touches and breaks before anything is edited |
| `/race-test <route or rule>` | prove a rule holds when 20 requests come at once |
| `/load-test <route>` | p50, p99 and requests per second with autocannon, before and after |
| `/check-work` | review the change against the rules before calling it done |

## Where things are

```
backend/src/
  main.ts                       three lines: calls bootstrap()
  app.ts                        createApp: every middleware and router, in request order. Start reading here
  common-libs/                  shared building blocks, each folder has an index.ts
    bootstrap/                  .env, environment check, Prisma + KvService, listen, close on SIGTERM
    constants/                  every setting, grouped; the only file that reads process.env
    validation/                 parse(schema, value): zod check, 400 with every problem; environment check
    api-response/               ok(res, data), HttpError helpers, prismaErrors, the one error handler
    jwt/                        TokenService (sign, verify), createAuth: the guard() middleware
    session/                    SessionService (signed-in devices, "is this login still open?"), cache-keys
    redis/                      KvService (Redis with in-memory fallback), globalRateLimit, rateLimit
    idempotency/                idempotent(): a repeated request gets the first answer
    audit/                      auditCreate / auditUpdate: who created and last changed a row
    user-roles/                 UserRole (from the database enum)
    prisma/                     schema.prisma, migrations/, seed.ts
    logger/                     one line per request, secrets hidden, request id
    openapi/, cors/             /docs and /docs-json from backend/openapi.json; allowed origins
    utils/                      password hashing, cursor pagination, circuit breaker
  modules/
    authentication/             register, login, refresh-token, logout, me, sessions
    users/                      admin CRUD on users, switch an account off; a user reads and renames themselves
    health/                     /health (ready: database answers) and /health/live (process runs)
    <name>/<name>.routes.ts     URLs and the middleware of each, in order
    <name>/<name>.controller.ts parse the input, call the service, ok(res, ...)
    <name>/<name>.service.ts    every rule and every query; no req or res
    <name>/<name>.schemas.ts    zod schemas: what a route accepts
    <name>/tests/               one spec per file with logic
backend/openapi.json            the API description, written by hand; the frontend types come from it
backend/tests/e2e/              end-to-end tests; concurrency.e2e-spec.ts sends many requests at once
backend/docs/                   HOW_WE_BUILD.md (start here), TESTING.md, CONCURRENCY.md, CPU_HEAVY.md
```

## Frontend (only when the project has a `frontend/` folder)

The same Next.js 14 app as the NestJS starter: `npm run dev:frontend` serves http://localhost:3001; sign in with a demo user. Its files are listed in `frontend/` itself; the users screen (`app/dashboard/users/page.tsx`) is the pattern to copy.

**Keeping both sides in sync.** `backend/openapi.json` is written by hand here (NestJS writes it from decorators; Express has none). When a route or a field changes, change `openapi.json` in the same commit, then `npm --prefix frontend run api:types`. Two checks catch a miss: an end-to-end test fails when a path in `openapi.json` is not a real route, and `npm run check` fails when the frontend types no longer match the file.

## Every answer has the same shape

```json
{ "statusCode": 200, "status": "success", "message": "Success", "data": { } }
```

Errors too, with `"status": "fail"`. Validation errors are 400 with the list in `data.errors`; a key a body may not have reads `"role should not exist"`.

## Protecting a route

In the module's `*.routes.ts`, middleware runs left to right:

```ts
router.get('/me', guard(), c.me);                                   // any signed-in user
router.get('/', guard(UserRole.ADMIN), c.list);                     // only admins
router.post('/login', limit('login'), c.login);                     // public, limited per address
router.post('/', guard(UserRole.ADMIN), idempotent(kv, config.idempotency), c.create);
// in a controller: req.user is the caller { userId, email, roles, sessionId }
```

A route without `guard()` is public. Order for every request: `globalRateLimit` in `app.ts` (too many requests from this address, on any route; 300 a minute, `GLOBAL_RATE_LIMIT_PER_MIN=0` turns it off), then on the route `guard()` (is the token valid, is that login still open, what is the user's role now, is the role allowed), then `limit()` (the route's own rule), then the handler.

**Behind a proxy** (nginx, a load balancer) set `TRUST_PROXY_HOPS=1` (the number of proxies). Without it every request seems to come from the proxy, so all callers share one rate limit counter. Never more than the real number: then a client could choose its own address.

**Tokens.** Login returns `accessToken` (15 minutes, sent as `Authorization: Bearer ...`) and `refreshToken` (7 days). When the API answers 401 `TokenExpiredError`, send the refresh token to `POST /v1/auth/refresh-token` for a new pair. Each refresh token works once; using an old one signs the user out on every device. Only its hash is stored.

**Sessions.** Every login is one row in the `Session` table, and both tokens carry its id. A user can be signed in on 10 devices at most, and each can be signed out alone:

| Route | What it does |
|---|---|
| `POST /v1/auth/logout` | ends this device's login; its access token is refused from the next request on |
| `GET /v1/auth/sessions` | the caller's devices, the current one marked |
| `DELETE /v1/auth/sessions/:id` | sign out one device |
| `DELETE /v1/auth/sessions` | sign out every device except this one |

A 401 with message `Session ended. Sign in again.` means the login is gone (signed out, account switched off, user deleted): do not refresh, sign in again.

**What is true now, not what the token says.** `guard()` reads the user's role and `isActive` on every request through `SessionService` (from a cache of 60 seconds, else from the database). A role change, `PATCH /v1/users/:id { "isActive": false }` and a delete take effect on that user's next request. If the database cannot answer, the request fails: a check is never skipped.

**What one request costs.** Two cache reads sent together, no database call. Once per `SESSION_CACHE_TTL_SEC` (default 60) per session the database is read and "last active" is written. A spec counts the calls ("cost of a request" in `session.service.spec.ts`), so the cost cannot grow unnoticed. When you add a write that changes who may do what, call `sessions.invalidateUser(userId)` after it, and `revokeAll(userId)` when the user must be signed out.

## Who created and changed a row

```ts
prisma.thing.create({ data: { ...body, ...auditCreate(req.user!) } })      // in the service, with the caller passed in
prisma.thing.update({ where, data: { ...body, ...auditUpdate(actor) } })   // never touches createdBy
prisma.thing.create({ data: { ...row, ...auditCreate(SYSTEM_ACTOR) } })    // seed, job: no user
```

Schemas are `.strict()`, so a body that sends `createdBy` or `updatedBy` is refused with 400.

## Helpers in common-libs

| Helper | Use it when | How |
|---|---|---|
| `limit('login')` | a route must not be called too often | add a rule to `rateLimit` in `constants`, put `limit('<rule>')` on the route |
| `idempotent(kv, config.idempotency)` | a create or pay action must not run twice on a double click or a retry | put it on the route after `guard()`; the client sends `Idempotency-Key: <fresh uuid per action>` |
| `KvService` | a value with an expiry, a counter, or "only one may do this" | pass `kv` to the service: `get`, `set(key, value, ttlMs)`, `setNx`, `incrWithTtl`, `del`, `delMany`, `delIfEquals`, `ttlMs` |
| `parse(schema, value)` | any input: body, query, params | first line of the controller |
| `clampLimit`, `decodeCursor`, `toPage` | a list can grow | see `UserService.getUsers`: ask for `limit + 1` rows, return `nextCursor` |

## Add a module

1. Add the table to `src/common-libs/prisma/schema.prisma` (with `createdAt`, `updatedAt`, `createdBy`, `updatedBy`), then `npm --prefix backend run db:migrate:dev add-<name>`.
2. Copy the shape of `src/modules/users/`: `<name>.schemas.ts`, `<name>.service.ts`, `<name>.controller.ts`, `<name>.routes.ts`, `tests/`.
3. Write the service spec first (`tests/<name>.service.spec.ts`), then the service until it passes.
4. In `src/app.ts`: create the service in `createServices`, mount the router under `/v1/<name>`.
5. Add the routes to `backend/openapi.json`, then `npm --prefix frontend run api:types` if there is a frontend.
6. Add the routes to `tests/e2e/app.e2e-spec.ts`: happy path, 400, 401, 403, 404.
7. Can two requests change the same row? Read `backend/docs/CONCURRENCY.md` and add a case to `tests/e2e/concurrency.e2e-spec.ts`.
8. `npm run check && npm run test:e2e`.

Rules the starter follows: every query is scoped to what the caller may see; a route for admins has `guard(UserRole.ADMIN)` and the service checks again; no file reads `process.env` except `common-libs/constants`; services get what they need through their constructor, created once in `app.ts`.
