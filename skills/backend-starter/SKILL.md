---
name: backend-starter
description: Start a new backend project from one of the kit's four starters (NestJS or Express, full or lite; full has Prisma, PostgreSQL, JWT login, users with roles, optional Next.js frontend), or build a custom one with them as the reference, and add features in guided, test-first steps - ask what is needed, agree a plan, build one slice at a time, stop at major decisions. Use when the user wants a new API or app, asks for a starter or a boilerplate, or adds a module to a project made from one.
---

# Backend starter

Work in guided mode: you ask, the user decides, you build one small tested step, you show the result. Never build the whole thing in one go.

In a project made from the starter, `AGENTS.md` and `docs/HOW_WE_BUILD.md` (under `backend/` in the full starter) are the rules, and `.claude/commands/` has the steps as commands: `/feature`, `/build`, `/change`, `/race-test`, `/load-test`, `/check-work`. Follow them; the sections below are the same flow.

## 0. Starter or custom: ask before anything else

When the user asks you to build an API, a backend or an app, first show the four starters and ask which one, or whether they want something different. One message:

| Starter | Command | What it has |
|---|---|---|
| NestJS full (default) | `starter <dir> [--with-frontend]` | Prisma + PostgreSQL, Redis (optional), JWT login with refresh rotation, signed-in devices, users with two roles, rate limits, idempotency, audit fields, Docker, e2e tests; optional Next.js app |
| Express full | `starter <dir> --express [--with-frontend]` | the same API (routes, answers, database, Docker, frontend) on plain Express 5 and zod: no decorators, no DI, easy to step through in a debugger |
| NestJS lite | `starter <dir> --lite` | NestJS only, data in memory, no Docker; pieces added with `starter add` |
| Express lite | `starter <dir> --express --lite` | Express 5 only, data in memory, no Docker; rate limit, request ids, safe logs, clean stop |

Recommend one: full for a product with users; lite for a small or short task or no Docker; Express when the user or the existing code uses Express or wants to debug every step. "Something different" (another framework, an existing repo, one script) is fine: then build it custom, with the closest starter as the **reference**. Read its files and copy its patterns (folder layout, response shape, one error handler, settings in one file, auth order, rate limits, tests next to the code) instead of inventing new ones; say which starter you used as the reference.

Where the starters are, to read them: `node_modules/@beastab/agent-workflow-kit/starters/` when the kit is installed in the project, or `starters/` in the kit's plugin folder (next to `skills/`). `app/` is NestJS full (backend, frontend, Docker), `express/` holds only what Express full changes (its `backend/`, README, agent rules; the rest comes from `app/`), `lite/` and `express-lite/` are the small ones. Not found: create one into a temporary folder with `--no-kit` and read that.

## 1. Ask first (one message, numbered, each with your recommendation)

1. Folder and project name.
2. Which starter (the table above), and frontend too (full only)? Default **no**. Yes adds a Next.js app with login and a users screen.
3. Redis? Default yes (Docker). Without it rate limits and idempotency keys are kept in memory.
4. Are ports 3000, 3001, 5433, 6380 free? If not, which to use.
5. The first feature: its name, its fields, who may do what (admin, user, owner only).

Wait for the answers. Do not create anything before.

## 2. Create and prove it runs

```bash
npx @beastab/agent-workflow-kit starter <dir> [--express] [--with-frontend]
cd <dir>
npm run setup                          # needs Docker running
npm run check && npm run test:e2e      # must be green before any change
```

Show the user the last line of each command. If one fails, fix that first; do not start the feature on a red project. Then tell them how to look: `npm run dev:backend`, open `http://localhost:3000/docs`, sign in as `admin@example.com` / `Password123!`.

### Lite instead

```bash
npx @beastab/agent-workflow-kit starter <dir> --lite
cd <dir> && npm install
npm run check && npm run test:e2e
```

`--express --lite` gives the Express version: a module is `<name>.routes.ts`, `.controller.ts`, `.service.ts`, `.schemas.ts` (zod), wired in `src/app.ts`; its README has the example. `starter add` does not apply to it.

Paths have no `backend/` prefix: `src/common-libs/`, `src/modules/`, `tests/e2e/`. Data lives in a `Map` inside the service until the user asks for a database. When the user says "add X", do not write it yourself: run the command, then do the wiring steps it prints, then the checks.

| The user asks for | Run |
|---|---|
| a per-user or per-route limit, a lock, "only once", a counter with expiry | `npx @beastab/agent-workflow-kit starter add kv` |
| safe retries, no double create or double pay | `npx @beastab/agent-workflow-kit starter add idempotency` |
| "who is calling", per-user data, without real login | `npx @beastab/agent-workflow-kit starter add auth-header` |
| real login, a real database | tell the user that is the full starter; ask before moving |

The project's `README.md` has the module example, the steps for a changed requirement, and the table of tools for two requests at once. Follow them.

### Full project: auth pieces (ask, then add)

Nothing below is in a new project. When the user's feature touches sign-in, or they ask how auth works, read `backend/docs/AUTH.md` and offer the pieces in one question, each with your recommendation. Add only what they choose: run the command, then the steps it prints, then the checks. Never write these by hand in a NestJS project.

| The user asks for | Run in the project folder |
|---|---|
| stay signed in N days, a hard end to every login | `npx @beastab/agent-workflow-kit starter add long-session` |
| stop password guessing per account | `npx @beastab/agent-workflow-kit starter add login-lockout` |
| send mail (reset, verify, notices) | `npx @beastab/agent-workflow-kit starter add mail` |
| forgot / reset password | `npx @beastab/agent-workflow-kit starter add password-reset` (adds `mail`) |

Left out on purpose; say so, do not build them unless the user asks: bot checks and CAPTCHA (the WAF and domain settings handle them), MFA, refresh tokens in cookies, social login. `AUTH.md` has the short answer for each. In an Express project, port a piece by hand with `starters/pieces/<name>/after/` as the reference.

## 3. Plan the feature, get the yes

Write the plan in `.agents/PLAN.md` (one screen): table and fields, routes with who may call each, the tests you will write, what is out of scope. Ask "Go with this plan?". Set `Status: approved` only after the user's yes.

## 4. Build one slice at a time, test first

For each slice, in this order, and stop after each for the user to look:

| Slice | Do | Done when |
|---|---|---|
| Table | edit `backend/src/common-libs/prisma/schema.prisma`; `npm --prefix backend run db:migrate:dev add-<name>` | migration file exists, `npm run check` green |
| Rules | write `modules/<name>/tests/<name>.service.spec.ts` first, run it red, then `<name>.service.ts` | spec green; it fails if you break the rule |
| Routes | `dto/<name>.dto.ts`, `<name>.controller.ts`, `<name>.module.ts`, register in `app.module.ts` | `npm run check` green (it fails when a logic file has no spec) |
| Proof | add to `backend/tests/e2e/app.e2e-spec.ts`: happy path, 400, 401, 403, 404 | `npm run test:e2e` green |
| Frontend, if the project has one | `npm --prefix frontend run api:types`; one function in `lib/api-client.ts`; test in `frontend/tests/`; page under `app/dashboard/<name>/` built from `components/ui` as `frontend/docs/HOW_WE_BUILD_UI.md` says (all four states, phone first); line in `components/layout/sidebar.tsx` | `npm run check` green (it also checks the UI rules); you opened the page at phone and desktop width, light and dark, and used it |

In Express full the Routes slice is `<name>.schemas.ts` (zod, `.strict()`), `<name>.controller.ts`, `<name>.routes.ts` with `guard()` / `limit()` / `idempotent()` on each route, the service created in `createServices` and the router mounted in `src/app.ts`, and the routes added by hand to `backend/openapi.json` (an e2e test fails when a path there is not a real route).

After each slice report: what you added (files), the test output line, what is next.

## 5. Stop and ask at these points (with your recommendation)

- A field or rule the plan did not cover.
- Who may see or change someone else's rows.
- Deleting: really delete, or mark as deleted.
- Anything that needs a new package, a new environment variable, or a change in `common-libs/`.
- A test you want to change or remove to get green.
- A requirement changed: say what it breaks and which tests change, before editing.
- Heavy work: how big the input can be, whether the request may wait, what a bad row does, whether it must survive a restart.

Decide the rest yourself and say what you chose.

## Where things go (do not invent other places)

- Shared building blocks: `backend/src/common-libs/<area>/` with an `index.ts`. Import as `common-libs/<area>`.
- A feature: `backend/src/modules/<name>/` with `<name>.controller.ts` (thin), `<name>.service.ts` (rules and database), `<name>.module.ts`, `dto/`, `tests/`.
- Settings: add to a group in `common-libs/constants/index.ts`, read with `config.get('group.name')`. Nothing else reads `process.env`. New variable also goes in `backend/.env.example`.
- Route protection: `@Auth()` any signed-in user, `@Auth(UserRole.ADMIN)` admins, `@Public()` no token. The caller: `@User() user: UserEntity`. Check ownership again in the service.
- Every list: `clampLimit`, `decodeCursor`, `toPage` from `common-libs/utils/pagination` (see `UserService.getUsers`).
- Create or pay routes: `@Idempotent()`. Routes that can be hammered: add a rule to `rateLimit` in constants and `@RateLimit('<rule>')`. Every route already has a per-address limit first (`GlobalRateLimitGuard`, `GLOBAL_RATE_LIMIT_PER_MIN`); behind a proxy `TRUST_PROXY_HOPS` must be set.
- Calls to another service: one `CircuitBreaker` per dependency (`common-libs/utils/circuit-breaker`).
- Who created and changed a row: a new business table has `createdAt`, `updatedAt`, `createdBy`, `updatedBy`; fill the last two with `auditCreate(user)` / `auditUpdate(user)` from `common-libs/audit` (`SYSTEM_ACTOR` in a seed or job). Never in a DTO.
- A write that changes a user's role or `isActive`, or anything else that decides who may call: afterwards `sessionService.invalidateUser(userId)`, and `revokeAll(userId)` when they must be signed out. Cache key names only in `common-libs/session/cache-keys.ts`.
- Code that runs on every request (guard, interceptor, middleware): no database call on the normal path, cache reads sent together, writes throttled, times in `constants` with an environment variable, a comment saying what one request costs and a spec that counts the calls. The rule and example are in the project's `README.md`, "What one request costs".
- Two requests can change the same row (status, stock, balance, "only once"): read `backend/docs/CONCURRENCY.md` first, pick the first fix in its table that fits, and add a parallel case to `backend/tests/e2e/concurrency.e2e-spec.ts` that you have seen fail.
- A big file, an import or export, a report, a long calculation: read `backend/docs/CPU_HEAVY.md` first. Stream files; move calculation over about 50 ms to a worker thread; ask before adding a parser or queue package.
- Every answer has the same shape; return plain data from the handler and let the interceptor wrap it. Throw Nest exceptions (`NotFoundException`, ...) for errors.
- Express: the same places and rules, without decorators. `@Auth(...)` is `guard(...)`, `@RateLimit('x')` is `limit('x')`, `@Idempotent()` is `idempotent(kv, config.idempotency)`, all on the route in `*.routes.ts`; the caller is `req.user`; settings are handed to a service's constructor; errors are `HttpError` helpers (`notFound()`, ...); handlers answer with `ok(res, data)`.

## Rules

- A spec for every file with logic, in the `tests/` folder next to that file (`modules/users/tests/`, `common-libs/redis/tests/`); `check:specs` fails otherwise. Write it before the code.
- Every query limited to what the caller may see.
- Comments say why. Keep each file small enough to read in one go.
- The first admin comes from a migration; `DEV_MASTER_PASSWORD` works only outside production. Tell the user to change the admin password and never to set that variable on a server.
