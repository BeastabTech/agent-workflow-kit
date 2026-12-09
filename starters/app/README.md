# __APP_NAME__

API starter: NestJS 10, Prisma 5, PostgreSQL 16, Redis 7 (optional), JWT login with access and refresh tokens, users with two roles. Optional Next.js frontend that signs in against it.

## Start

Needs Node 20 or newer and Docker.

```bash
npm run setup         # env file, Postgres + Redis in Docker, install, migrate, demo users
npm run dev:backend   # API with reload on http://localhost:3000/v1, docs on /docs
```

Demo users (password `Password123!`): `admin@example.com` (ADMIN), `user@example.com` (USER).

Everything in Docker instead (API, and the web app when the project has one): `npm run docker:full`. The API image runs with `NODE_ENV=production`, so the development master password is off there.

## Commands

| Command | What it does |
|---|---|
| `npm run check` | Backend: type check, "every file has a spec" and "no file over 200 lines" checks, unit tests. Frontend, if present: types still match the backend, type check, tests |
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

The commands are files in `.claude/commands/`; another agent tool can be told to open one and follow it.

## Where things are

```
backend/src/
  main.ts                       three lines: calls bootstrap()
  app.module.ts                 ConfigModule, modules, global guards, interceptor, error filter
  common-libs/                  shared building blocks, each folder has an index.ts
    bootstrap/                  setupApp (helmet, CORS, validation, /v1, Swagger) and bootstrap()
    constants/                  every setting, grouped; the only file that reads process.env
    validation/                 validation pipe; environment check at boot
    api-response/               response shape, response interceptor, the one error filter
    jwt/                        JwtStrategy, JwtAuthGuard, @Auth(), @Public(), @User(), UserEntity
    session/                    SessionService (signed-in devices, "is this login still open?"), SessionGuard, cache-keys
    audit/                      auditCreate / auditUpdate: who created and last changed a row
    user-roles/                 UserRole, @UserRoles(), RolesGuard
    prisma/                     PrismaService, schema.prisma, migrations/, seed.ts
    redis/                      KvService (Redis with in-memory fallback), GlobalRateLimitGuard, @RateLimit, RateLimiterGuard
    idempotency/                @Idempotent() and its interceptor
    swagger/, cors/             API docs and allowed origins
    utils/                      password hashing, cursor pagination
    <area>/tests/               the specs of that area (session/tests/, redis/tests/, ...)
  modules/
    authentication/             register, login, refresh-token, logout, me, sessions
    users/                      admin CRUD on users, switch an account off; a user reads and renames themselves
    health/                     /health (ready: database answers) and /health/live (process runs)
    <name>/dto/                 request and response shapes
    <name>/tests/               one spec per file with logic
backend/tests/e2e/              end-to-end tests; concurrency.e2e-spec.ts sends many requests at once
backend/docs/                   HOW_WE_BUILD.md (start here), TESTING.md, CONCURRENCY.md, CPU_HEAVY.md
```

## Frontend (only when the project has a `frontend/` folder)

Next.js 14, React 18, Tailwind, lucide-react icons. `npm run dev:frontend` serves http://localhost:3001; sign in with a demo user. Light and dark mode; works from a 360 px phone up. Colours are theme roles in `app/globals.css`: change the brand there.

```
frontend/
  app/login/page.tsx            sign-in form
  app/dashboard/layout.tsx      the one place that requires a signed-in user
  app/dashboard/page.tsx        home: who you are, rename yourself
  app/dashboard/users/page.tsx  admin screen: list, add, change role, delete (the pattern to copy)
  components/providers/         auth-provider (who is signed in), query-provider (data cache)
  components/layout/            sidebar (add a menu line here for a new page), phone top bar
  components/ui/                Page, PageHeader, Panel, Stat, Button, Field, Table, Badge, Tabs, Sheet, ConfirmDialog, states
  docs/HOW_WE_BUILD_UI.md       the look, the pieces, the rules (read before any screen)
  lib/api-client.ts             every backend call, one function each
  lib/types/api.ts              names for the backend's shapes
  lib/types/api.generated.ts    written by a command, never by hand
  lib/token.ts                  where the two login tokens are kept
  tests/                        api client, token, login page, users page, ui pieces, ui rules
```

**Keeping both sides in sync.** After any backend change to a route or DTO: `npm --prefix frontend run api:types`. It rebuilds `backend/openapi.json` from the backend code and regenerates the frontend types, so a renamed or removed field becomes a type error in the frontend. `npm run check` fails when someone forgot.

**Add a screen:** endpoint in the backend first, `api:types`, one function in `lib/api-client.ts`, a test in `frontend/tests/`, then `app/dashboard/<name>/page.tsx` built from the pieces in `components/ui` (see `frontend/docs/HOW_WE_BUILD_UI.md`) and a line in `components/layout/sidebar.tsx`.

`npm run docker:full` also builds and runs the web app in Docker on port 3001. The API address is written into the frontend at build time (`NEXT_PUBLIC_API_URL` in `docker-compose.yml`): it is the address the browser uses, and changing it needs a rebuild.

## Every answer has the same shape

```json
{ "statusCode": 200, "status": "success", "message": "OK", "data": { } }
```

Errors too, with `"status": "fail"`. Validation errors are 400 with the list in `data.errors`.

## Protecting a route

```ts
@Get('me')      @Auth()                  // any signed-in user
@Get('')        @Auth(UserRole.ADMIN)    // only admins
@Post('login')  @Public()                // no token needed
getUser(@User() user: UserEntity)        // the caller: { userId, email, roles, sessionId }
getUser(@User('userId') id: string)      // one field of it
```

Every route needs a token unless it has `@Public()`. Five global guards run in this order: `GlobalRateLimitGuard` (too many requests from this address, on any route; 300 a minute, `GLOBAL_RATE_LIMIT_PER_MIN=0` turns it off), `JwtAuthGuard` (is the token valid), `SessionGuard` (is that login still open, and what is the user's role now), `RolesGuard`, `RateLimiterGuard` (the route's own `@RateLimit`).

**Behind a proxy** (nginx, a load balancer) set `TRUST_PROXY_HOPS=1` (the number of proxies). Without it every request seems to come from the proxy, so all callers share one rate limit counter. Never more than the real number: then a client could choose its own address. A flood is stopped in front of the app (proxy, load balancer, CDN); the app's limits are for one noisy client and for login guessing.

**Tokens.** Login returns `accessToken` (15 minutes, sent as `Authorization: Bearer ...`) and `refreshToken` (7 days). When the API answers 401 `TokenExpiredError`, send the refresh token to `POST /v1/auth/refresh-token` for a new pair. Each refresh token works once; using an old one signs the user out on every device. Only its hash is stored.

**Sessions.** Every login is one row in the `Session` table, and both tokens carry its id. So a user can be signed in on several devices (10 at most), and each can be signed out alone:

| Route | What it does |
|---|---|
| `POST /v1/auth/logout` | ends this device's login; its access token is refused from the next request on |
| `GET /v1/auth/sessions` | the caller's devices, the current one marked |
| `DELETE /v1/auth/sessions/:id` | sign out one device |
| `DELETE /v1/auth/sessions` | sign out every device except this one |

A 401 with message `Session ended. Sign in again.` means the login is gone (signed out, account switched off, user deleted): do not refresh, sign in again.

**What is true now, not what the token says.** `SessionGuard` reads the user's role and `isActive` on every request (from a cache of 60 seconds, else from the database). A role change, `PATCH /v1/users/:id { "isActive": false }` and a delete take effect on that user's next request. The database is the truth; `KvService` only saves reads. If the database cannot answer, the request fails: a check is never skipped.

**What one request costs.** `SessionGuard` runs on every request: two cache reads sent together, no database call. Once per `SESSION_CACHE_TTL_SEC` (default 60, set in `backend/.env`) per session the database is read and the session's "last active" time is written. Eventually consistent: in a rare race an old role or session state can stay cached up to that time.

**Rule for anything that runs on every request** (a guard, an interceptor, middleware):

- No database call on the normal path. Read from `KvService`; ask the database only on a cache miss.
- Calls that do not need each other's answer go out together (`Promise.all`).
- A write is throttled: at most once per period, and on the miss path, not per request.
- Every time and limit is in `common-libs/constants` with a default, and has an environment variable when a deployment may need another value (add it to `.env.example` and to the environment check).
- A short comment at the top says what one request costs. A spec counts the calls, so the cost cannot grow unnoticed (see "cost of a request" in `session.service.spec.ts`).

When you add a write that changes who may do what, call `sessionService.invalidateUser(userId)` after it, and `revokeAll(userId)` when the user must be signed out. Cache key names live in `common-libs/session/cache-keys.ts` only.

## Who created and changed a row

Business tables carry `createdAt`, `updatedAt`, `createdBy`, `updatedBy`. The last two are filled in one place:

```ts
prisma.thing.create({ data: { ...dto, ...auditCreate(user) } })            // user = @User() of the request
prisma.thing.update({ where, data: { ...dto, ...auditUpdate(user) } })     // never touches createdBy
prisma.thing.create({ data: { ...row, ...auditCreate(SYSTEM_ACTOR) } })    // seed, job: no user
```

Never put `createdBy` or `updatedBy` in a DTO: the validation pipe then refuses them in a request body. Tables that only serve the system (`Session`) do not carry them.

## Helpers in common-libs

| Helper | Use it when | How |
|---|---|---|
| `@RateLimit('login')` | a route must not be called too often | add a rule to `rateLimit` in `constants`, put the decorator on the route |
| `@Idempotent()` | a create or pay action must not run twice on a double click or a retry | put it on the route; the client sends `Idempotency-Key: <fresh uuid per action>` |
| `KvService` | you need a value with an expiry, a counter, or "only one may do this" | inject it: `get`, `set(key, value, ttlMs)`, `setNx`, `incrWithTtl`, `del`, `delMany`, `delIfEquals`, `ttlMs` |
| `auditCreate`, `auditUpdate` | a table records who created and changed its rows | spread into `data`, see above |
| `clampLimit`, `decodeCursor`, `toPage` | a list can grow | see `UserService.getUsers`: ask for `limit + 1` rows, return `nextCursor` |

`@Idempotent()` answers: first request runs; a repeat with the same key gets the first answer and header `Idempotent-Replayed: true`; a repeat while the first is still running gets 409; the same key with a different body gets 422; a failed request is not remembered.

## Add a module

1. Add the table to `src/common-libs/prisma/schema.prisma` (with `createdAt`, `updatedAt`, `createdBy`, `updatedBy`), then `npm --prefix backend run db:migrate:dev add-<name>`.
2. Copy the shape of `src/modules/users/`: `dto/`, `<name>.service.ts`, `<name>.controller.ts`, `<name>.module.ts`, `tests/`.
3. Write the service spec first (`tests/<name>.service.spec.ts`), then the service until it passes.
4. Register the module in `src/app.module.ts`.
5. Add its routes to `tests/e2e/app.e2e-spec.ts`: happy path, 400, 401, 403, 404.
6. Can two requests change the same row? Read `backend/docs/CONCURRENCY.md` and add a case to `tests/e2e/concurrency.e2e-spec.ts`.
7. Big file or long calculation? Read `backend/docs/CPU_HEAVY.md` first.
8. `npm run check && npm run test:e2e`.

Rules the starter follows: every query is scoped to what the caller may see; a route for admins has `@Auth(UserRole.ADMIN)` and the service checks again; settings are read with `config.get('group.name')`, and no file reads `process.env` except `common-libs/constants`; modules import shared code as `common-libs/...`.
