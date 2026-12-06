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
| `npm run check` | Backend: type check, "every file has a spec" check, unit tests. Frontend, if present: types still match the backend, type check, tests |
| `npm run test:e2e` | Real HTTP requests against the app and a separate test database |
| `npm --prefix backend run db:migrate:dev <name>` | New migration after editing `src/common-libs/prisma/schema.prisma` |
| `docker compose down` | Stop Postgres and Redis (`-v` also deletes their data) |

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
    user-roles/                 UserRole, @UserRoles(), RolesGuard
    prisma/                     PrismaService, schema.prisma, migrations/, seed.ts
    redis/                      KvService (Redis with in-memory fallback), @RateLimit, RateLimiterGuard
    idempotency/                @Idempotent() and its interceptor
    swagger/, cors/             API docs and allowed origins
    utils/                      password hashing, cursor pagination
    tests/                      specs for everything in common-libs
  modules/
    authentication/             register, login, refresh-token, logout, me
    users/                      admin CRUD on users; a user reads and renames themselves
    health/
    <name>/dto/                 request and response shapes
    <name>/tests/               one spec per file with logic
backend/tests/e2e/              end-to-end tests
```

## Frontend (only when the project has a `frontend/` folder)

Next.js 14, React 18, Tailwind. `npm run dev:frontend` serves http://localhost:3001; sign in with a demo user.

```
frontend/
  app/login/page.tsx            sign-in form
  app/dashboard/layout.tsx      the one place that requires a signed-in user
  app/dashboard/page.tsx        home: who you are, rename yourself
  app/dashboard/users/page.tsx  admin screen: list, add, change role, delete (the pattern to copy)
  components/providers/         auth-provider (who is signed in), query-provider (data cache)
  components/layout/            header, sidebar (add a menu line here for a new page)
  components/ui/                button, input, card, table
  lib/api-client.ts             every backend call, one function each
  lib/types/api.ts              names for the backend's shapes
  lib/types/api.generated.ts    written by a command, never by hand
  lib/token.ts                  where the two login tokens are kept
  tests/                        api client, token, login page, users page
```

**Keeping both sides in sync.** After any backend change to a route or DTO: `npm --prefix frontend run api:types`. It rebuilds `backend/openapi.json` from the backend code and regenerates the frontend types, so a renamed or removed field becomes a type error in the frontend. `npm run check` fails when someone forgot.

**Add a screen:** endpoint in the backend first, `api:types`, one function in `lib/api-client.ts`, a test in `frontend/tests/`, then `app/dashboard/<name>/page.tsx` and a line in `components/layout/sidebar.tsx`.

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
getUser(@User() user: UserEntity)        // the caller: { userId, email, roles }
getUser(@User('userId') id: string)      // one field of it
```

Every route needs a token unless it has `@Public()`: `JwtAuthGuard` and `RolesGuard` are global.

**Tokens.** Login returns `accessToken` (15 minutes, sent as `Authorization: Bearer ...`) and `refreshToken` (7 days). When the API answers 401 `TokenExpiredError`, send the refresh token to `POST /v1/auth/refresh-token` for a new pair. Each refresh token works once; using an old one signs the user out. Only its hash is stored, on the user row, so one user has one session.

## Helpers in common-libs

| Helper | Use it when | How |
|---|---|---|
| `@RateLimit('login')` | a route must not be called too often | add a rule to `rateLimit` in `constants`, put the decorator on the route |
| `@Idempotent()` | a create or pay action must not run twice on a double click or a retry | put it on the route; the client sends `Idempotency-Key: <fresh uuid per action>` |
| `KvService` | you need a value with an expiry, a counter, or "only one may do this" | inject it: `get`, `set(key, value, ttlMs)`, `setNx`, `incrWithTtl`, `del`, `delIfEquals`, `ttlMs` |
| `clampLimit`, `decodeCursor`, `toPage` | a list can grow | see `UserService.getUsers`: ask for `limit + 1` rows, return `nextCursor` |

`@Idempotent()` answers: first request runs; a repeat with the same key gets the first answer and header `Idempotent-Replayed: true`; a repeat while the first is still running gets 409; the same key with a different body gets 422; a failed request is not remembered.

## Add a module

1. Add the table to `src/common-libs/prisma/schema.prisma`, then `npm --prefix backend run db:migrate:dev add-<name>`.
2. Copy the shape of `src/modules/users/`: `dto/`, `<name>.service.ts`, `<name>.controller.ts`, `<name>.module.ts`, `tests/`.
3. Write the service spec first (`tests/<name>.service.spec.ts`), then the service until it passes.
4. Register the module in `src/app.module.ts`.
5. Add its routes to `tests/e2e/app.e2e-spec.ts`: happy path, 400, 401, 403, 404.
6. `npm run check && npm run test:e2e`.

Rules the starter follows: every query is scoped to what the caller may see; a route for admins has `@Auth(UserRole.ADMIN)` and the service checks again; settings are read with `config.get('group.name')`, and no file reads `process.env` except `common-libs/constants`; modules import shared code as `common-libs/...`.
