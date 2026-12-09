# Changelog

## Unreleased

## 0.13.0

- Starter web app (`--with-frontend`) has a real look and UI rules, modelled on a production admin panel:
  - **Theme.** Colour roles (`page`, `surface`, `sunken`, `line`, `ink`, `muted`, `faint`, `accent`, `danger`, `success`, `warning`, `info`, `scrim`) are CSS variables in `app/globals.css`, with a light set and a dark set; the brand is three variables. Light and dark mode: a switch in the menu, the system setting until the user picks, and no flash on load. Inter for text, Bebas Neue for titles, DM Mono for labels, served by the app itself (`next/font`).
  - **Pieces** in `components/ui`: `Page`, `PageHeader`, `Panel`, `Stat`, `Button` (variants, `busy`, 44 px), `Field`/`Input`/`Select`/`Textarea`, `Table` (one card per row on phones), `Badge`, `Tabs`, `Sheet` (bottom sheet on phones, Esc, focus in and back), `ConfirmDialog`, `LoadingState`/`ErrorState`/`EmptyState`. One new dependency: `lucide-react` for icons.
  - **Layout.** Sidebar with grouped links and icons, the signed-in user and their role, the theme switch and sign out; on phones a top bar and a drawer.
  - **Screens.** Login (brand panel and form, show/hide password), home (header with account stats, rename, account details), users (add in a sheet, role select, delete through a confirm dialog instead of `window.confirm`, loading, error with retry and empty states), 404.
  - **Rules.** `frontend/docs/HOW_WE_BUILD_UI.md`: the look, which piece for what, the page template, phone-first rules, words and access, and the check before "done". `tests/ui-rules.test.ts` fails on raw Tailwind palette colours, hex or `rgb()` in components, colour in inline styles, browser dialogs, and a dashboard page without `Page` and `PageHeader`. The project index, the README, the `backend-starter` and `frontend-design` skills point to it, and a kit test keeps the template itself within the rules.

## 0.12.0

- Working first: the kit now delivers what was asked, working, before it improves it. Seen in a real run: lots of questions, a plan that quietly left out the part the user said to "discuss later", and 300 green tests on a feature that could not be used in the demo.
  - **Asked vs delivered.** `.agents/PLAN.md` gets a Requirements table in the user's own words. A row leaves scope only with the user's typed yes, quoted. "Later" means `ask at <slice>`. `discover`, `plan`, `manager`, `closeout`, the `closer` and `qa-tester` agents, and the worker brief all check it. Closeout puts a MISSING row first, ahead of any code finding.
  - **Slice 1 is the whole flow.** The first slice runs the user's whole asked flow end to end in its thinnest form, never one layer (schema only, backend only). Hardening comes after. Applies in `discover`, `plan`, the project `AGENTS.md`, the compact preset, the working agreement, every starter's `AGENTS.starter.md` and `HOW_WE_BUILD.md`, and `/feature` and `/build`.
  - **Done needs a demo.** The Definition of Done, the closeout report and `/check-work` add "Asked vs delivered" and "Demo": the flow run in the app with demo data, as each role. Green tests without it is "done except demo".
  - **At most three questions.** The project rule used to ask for every blocking question in one message, which contradicted `discover` ("one at a time"). Both now say: at most three blocking questions, each with a recommendation; every other open point is written as `Assumed: <x>` for the user to correct.
  - A lint test keeps these rules in the templates, skills and starters.

## 0.11.0

- `starter add <piece>` works in full NestJS projects, with four optional auth pieces. The agent offers them and adds one only after the user says yes:
  - `long-session`: stay signed in 30 days (the refresh token now lasts 30 days and every refresh issues a new one), with a hard end after 90 days (`Session.expiresAt`, `SESSION_ABSOLUTE_DAYS`). Past it, both the access token and the refresh token are refused.
  - `login-lockout`: 5 wrong passwords within 15 minutes lock that account for 15 minutes (429, even for the right password), counted per account so credential stuffing from many addresses is caught. Unknown emails are counted the same way and run a dummy bcrypt check, so neither the answer nor its timing reveals which emails exist. The lock is temporary, so nobody can lock a user out for good.
  - `mail`: `MailService.enqueue()` writes to a `MailOutbox` table; `MailWorker` sends due mails with retries and a growing wait, claims each row with one conditional update so several API copies never send a mail twice, and returns mails stuck by a stopped copy. Development mails are text files in `MAIL_DIR`; production plugs a provider into `MAIL_TRANSPORT`.
  - `password-reset` (adds `mail`): `POST /v1/auth/password/forgot` always answers the same; at most 3 links an hour per account; the token is 32 random bytes stored only as a SHA-256 hash, valid 30 minutes, and a newer link ends older ones. `POST /v1/auth/password/reset` uses the token and changes the password in one transaction (a link works once, even clicked twice at the same moment), then signs out every device and mails a notice.
  Each piece is a folder in `starters/pieces/<name>` with `after/` (its files) and `base/` (the changed files as it found them). A changed file is merged with `git merge-file --union`, so the project's own edits stay and pieces can be added in any order. A piece already in the project is skipped. Kit tests check every piece alone and all together, and fail when a core file a piece changes moves on without the piece.
- Full starter: `backend/docs/AUTH.md` says how sign-in works, which piece adds what, and what is left out on purpose (bot checks and CAPTCHA belong to the WAF and domain settings; MFA, refresh tokens in cookies and social login are later pieces), with short answers to the usual questions. The `backend-starter` skill offers the pieces in one question and adds only what the user picks.
- Full starter: `AuthModule` lists one provider per line, so pieces each add their own line.

- NestJS starters (full and lite): logs are masked. `setupApp` installs `common-libs/logger` (`AppLogger`), so every `new Logger(Name)` line and Nest's own lines go through one masker: values under secret-looking keys (token, password, secret, authorization, cookie, api key) become `[REDACTED]` at any depth, `token=...` and `Bearer ...` inside text and logged URLs are hidden, and emails print as `a***@example.com`. Each line names its service. Lines written while the app starts are buffered until the masking logger is in place. No service code changes.

## 0.10.0

- Express full starter: `starter <dir> --express [--with-frontend]` creates the full starter's API on plain Express 5 and zod, with no decorators or dependency injection: the same routes and answers, Prisma schema and migrations, seed, Docker setup, end-to-end tests and Next.js frontend. JWT access and refresh tokens with rotation and reuse detection, signed-in devices (`SessionService`, cached in `KvService` with Redis or memory), roles, per-address and per-route rate limits, `idempotent()`, audit fields, `/docs`. A route's protection is middleware on that route: `guard(UserRole.ADMIN)`, `limit('login')`, `idempotent(kv, ...)`. `backend/openapi.json` is written by hand; an end-to-end test fails when a path in it is not a real route, and a kit test compares it with the routes files. Files shared with the NestJS backend or with express-lite are copies, and a test keeps them equal.
- `backend-starter` skill: asked to build an API or an app, the agent first shows the four starters (NestJS or Express, full or lite) with what each has and asks which one, or whether to build something different; a custom build uses the closest starter as the reference, read from `node_modules/@beastab/agent-workflow-kit/starters/` or the plugin folder.
- Starter template folders open in an editor without "Cannot find module" for relative imports: files a template imports but takes from another starter at creation time are kept as copies beside it, and a test checks every relative import resolves.
- Express lite starter: `starter <dir> --express --lite` creates the small API on plain Express 5, TypeScript and zod, with the same folders, answer shape, checks and guides as the NestJS starters and no decorators or dependency injection. `src/app.ts` lists every step a request takes, in order. It has a per-address rate limit (`GLOBAL_RATE_LIMIT_PER_MIN`, `TRUST_PROXY_HOPS`), `rateLimit()` for one route, `parse(schema, value)` for input, `HttpError` helpers and one error handler, a request id in every answer and log line, secrets hidden in logs, a start-up check of the environment, a clean stop on SIGTERM, and VS Code entries to debug the API, one test file or the end-to-end tests. `starter add` refuses an Express project (its pieces are NestJS code). `parse()` names each key a `.strict()` schema refuses (`"role should not exist"`), and a 429 says when to come back, as the NestJS starters do.
- `.agents/tools/leftovers.js` (new, copied by `init`): lists what looks done but is not in the branch's changes: a secret still in code, a synchronous call that freezes a Node.js server in request code (`Atomics.wait`, `execSync`, `readFileSync`, ...), and comments that put a fix off (`TODO`, "known issue", "fix later"). Exit 1 when it finds something. `--base <ref>` and `--all`. The `closeout` skill and the `closer` agent run it. The PR check reports the same two kinds as should-fix comments (with the secret scan; no model needed).
- `timebox` skill: for work against a clock (a timed exercise, a screen-share session, a take-home, an incident). Rank problems by risk and effort in lines, ask every decision in one message, fix in place with the smallest diff (no port or rewrite), and write `NOTES.md` with what was fixed and what was deferred and why. The `plan` skill names a step that touches more than about 10 files, or moves code to a new framework, as a rewrite and gives the in-place fix beside it.
- Session start, in a kit project: names other enabled plugins whose PreToolUse hooks also check Write, Edit or Bash, with the `enabledPlugins` line that turns one off for this project only. Two write gates make every new file cost an extra turn.

## 0.9.0

- Starter: a per-address limit on every route, checked before the token (`GlobalRateLimitGuard`, first global guard): 300 requests a minute, `GLOBAL_RATE_LIMIT_PER_MIN=0` turns it off for load tests. Both rate limit guards count through one helper (`redis/rate-limit.ts`). In lite it comes with `starter add kv`.
- Starter: `TRUST_PROXY_HOPS` (default 0). Behind a proxy, set it to the number of proxies so `req.ip` is the caller's address; before, every caller behind a proxy shared one rate limit counter (one person's wrong logins blocked everyone).

## 0.8.0

- Starter, how agents work in a project: both starters ship a short `AGENTS.md` (with the kit: a "This project" section added to the kit's `AGENTS.md`), `docs/HOW_WE_BUILD.md` (read first, ask with options, plan, yes, one slice at a time test first; small files, constants, reuse, no extra layers, ask before breaking anything) and `docs/TESTING.md` (unit, end to end, many requests at once, latency with `npx autocannon`). Slash commands in `.claude/commands/`: `/feature`, `/build`, `/change`, `/race-test`, `/load-test`, `/check-work`. Lite also gets `CONCURRENCY.md` and `CPU_HEAVY.md`.
- Starter: `npm run check` fails when a source file is longer than 200 lines (`scripts/check-size.js`). `KvService`'s in-memory map moved to `memory-store.ts` to stay under it.
- Starter, sessions: every login is a row in a new `Session` table and both tokens carry its id, so a user can be signed in on several devices (10 at most). `POST /auth/logout` ends that device's login at once (before: the access token worked until it expired, and every device was signed out). New routes `GET /auth/sessions`, `DELETE /auth/sessions/:id`, `DELETE /auth/sessions`. The refresh token hash moves from the user row to the session row: **upgrading signs every user out once**. The starter's migrations are now one `init` migration (tables and the first admin): a new project starts with one file. A project made from 0.7.0 keeps its own migrations and adds a new one for these columns. Rotation is one database statement, so the same refresh token sent twice at the same moment wins once.
- Starter, what is true now: a new global `SessionGuard` (after `JwtAuthGuard`) refuses a token whose session is revoked or whose user is deleted or switched off, and takes the role from the database (cached 60 seconds in `KvService`) instead of from the token. A role change works on the next request. `User.isActive` with `PATCH /users/:id { isActive }` for admins. Cache keys are built in one file. Eventually consistent: a request racing a change can cache the old answer for at most the cache time.
- Starter, cost per request: the session check is two cache reads sent together and no database call; the database is read and "last active" is written once per `SESSION_CACHE_TTL_SEC` (default 60, in `constants`, settable in `.env`). A spec counts the calls. README and the `backend-starter` skill carry the rule for anything that runs on every request.
- Starter, `KvService`: `delMany`; logs once when Redis is back; writes and deletes made in memory during an outage are copied to Redis on recovery, then memory is emptied (before: an old value in Redis could win over a newer one); expired keys nobody reads are removed.
- Starter, audit fields: `createdBy` / `updatedBy` on `User`, filled by `auditCreate` / `auditUpdate` from the signed-in user's email (`SYSTEM_ACTOR` for seeds and jobs), never from a request body.
- Starter: `GET /health/live` (process runs) beside `GET /health` (database answers). `UpdateUserDto.isActive` refuses text such as `"false"`.
- Starter guides for agents and people: `backend/docs/CONCURRENCY.md` (read-check-write, atomic write, version column, row lock, lock key, cache marks, how to test a race) and `backend/docs/CPU_HEAVY.md` (streams for big files, worker threads, child processes, job table, how to test that the API stays free). `tests/e2e/concurrency.e2e-spec.ts` sends many requests at once; one case, the lost update, is switched off and names the four changes that make it pass.
- Frontend: `listSessions`, `revokeSession`, `revokeOtherSessions` in the API client; types regenerated (`isActive`, `SessionDto`).
- The `backend-starter` skill points to the audit helper, the session invalidation rule and both guides.

## 0.7.0

- Lite starter: `starter <dir> --lite` creates a NestJS-only project with the same layout and code as the full starter and nothing that needs infrastructure (no Docker, database, Redis or login). Its shared files are read from the full starter, so the two cannot drift. `starter add kv | idempotency | auth-header` copies a building block into a lite project and prints the wiring; `auth-header` takes the caller from the `x-user-id` header as a stand-in for real login. The full starter is unchanged.
- The `backend-starter` skill offers both sizes and, in a lite project, adds pieces with the command instead of writing them.

## 0.6.0

- Starter: `npx @beastab/agent-workflow-kit starter <dir> [--with-frontend]` creates a runnable project and sets the kit up in it. Backend: NestJS 10, Prisma 5, PostgreSQL 16, optional Redis 7; `common-libs/` (bootstrap, constants with `ConfigModule`, jwt with `@Auth()` / `@Public()` / `@User()`, user-roles, prisma, api-response, redis `KvService` with in-memory fallback, `@RateLimit`, `@Idempotent()`, circuit breaker, cursor pagination) and `modules/` (authentication with access and refresh tokens, users with ADMIN and USER, health). One response shape, one error filter, environment check at boot. The first admin is created by a migration; a development-only master password signs in to any account and the app refuses to start with it in production. Tests in each module's `tests/` folder, a check that every logic file has a spec, end-to-end tests on real Postgres and Redis.
- Optional frontend: Next.js 14 with login, a home page and an admin users screen. Its types are generated from the backend's API description, and `npm run check` fails when the two drift. Expired access tokens are refreshed once and the request repeated. `npm run docker:full` runs API and web app in Docker.
- New skill `backend-starter`: asks what is needed, agrees a plan, then builds one tested slice at a time and stops at major decisions.
- CI runs the starter for real on Linux: create, setup with Docker, check, end-to-end tests, frontend build.
- Lint: the "no home paths" test no longer mistakes a project folder such as `modules/users/` for a home directory.

## 0.5.2

- Checks before rules. The `lessons` skill starts with a decision order: a check that fails (test, type, lint, hook), then a design where the mistake cannot be made, then deleting the bad example, and only then a written lesson or a rule. `self-review` asks for evidence a reviewer can check (screenshot or recording for anything a user sees, states exercised for a flow, before and after numbers for performance) and the Done report has a line for it. `safe-change` and `closeout` remove the pattern a change replaced, so the next agent does not copy it. `manager` checks the type check, lint and tests are reliable before adding agents.
- Comment rule for projects: a comment says why; none that excuses a shortcut; a comment a change makes false is fixed in that change; what must always hold is a test or a type.
- `AGENTS.md` template tells agents on any tool where the team's remembered decisions and the open setup questions are (`.agents/config.json`: `mergeFlow`, `unset`).
- Fix: an env template with an environment name before the suffix (`.env.production.example`) was treated as a real env file: `init` listed it under `trackedEnvFiles` and the secret scan refused to commit it. Templates are now recognised whatever comes between `.env` and `.example` / `.sample` / `.template` / `.dist` / `.defaults`.
- The package is also published to GitHub Packages on each release, so it shows on the repository page; README has npm, stable and CI badges.
- The kit has its own `AGENTS.md` (and a `.claude/CLAUDE.md` pointer) for agents working on the kit: map, commands, rules for a change, traps.

## 0.5.1

- The npm package is named `@beastab/agent-workflow-kit` (the maintainer's npm scope). 0.5.0 carried `@beastabtech/...`, a scope that does not exist on npm, and was never published there. No other change.

## 0.5.0

- One command, no clone: `npx github:BeastabTech/agent-workflow-kit#stable init` (also `export-skills`, `remove`, `version`). The repository is now a publishable npm package (zero dependencies; named `@beastab/agent-workflow-kit` from 0.5.1) with a small CLI in `bin/` that routes to the existing scripts.
- Removal: `remove` undoes `init` and `export-skills`. `init` now writes `.agents/kit-manifest.json`, the files it wrote with a hash of each; `remove` deletes only files that are still exactly what the kit wrote, keeps and lists edited ones (`--force` removes them too), deletes the kit's local state, and takes its lines out of `.gitignore`. It shows the list first and deletes only with `--yes`.
- Stable channel: a `stable` branch points at the release to use by default (`#stable`, `@stable`); new releases are promoted to it deliberately. See `docs/PUBLISHING.md`.

## 0.4.1

- Hook state stays out of git everywhere. `.agents/.budget/`, `.gate/`, `.loops/` and `.read/` now carry their own `.gitignore` (`*`), so the plugin no longer leaves an untracked `.agents/.budget/` in repositories where `init` never ran. A folder an older version left behind is repaired on the next write.
- `init` checks `.gitignore`: the report lists lines for things that exist and git does not ignore (env files, `node_modules/`, build and cache folders) under `gitignoreSuggest`, adds the ones the owner accepts (`"gitignore": [...]` in the answers), always ignores `.claude/settings.local.json`, and names env files that are already committed (`trackedEnvFiles`).
- Setup asks less up front. The `init` skill asks seven essentials and leaves the rest (`owners`, `protectedFiles`, `workMode`, `commitPolicy`, `timezone`, git hooks, optional files) for the moment a task first needs them. Unanswered settings are listed under `"unset"` in `.agents/config.json` and named in the session-start note.
- `init` takes the base branch from git when the answers do not name one, and protects it.
- Merging a feature into a branch that runs ahead (release to `dev`, `staging`). The `git-workflow` skill now has the flow: ask the team's way once and remember it in `mergeFlow`, measure conflicts first with `git merge-tree`, resolve on a branch cut from the target, a table of what the agent resolves itself and what it asks, proof steps, then deliver. New `back-merge` check: merging, pulling or rebasing a `mergeFlow.noBackMerge` branch into a feature branch asks (denied in `strict`).

## 0.4.0

- PR check: a reusable workflow (`.github/workflows/pr-check.yml`) any repository can call for a secret scan and a short AI review of each pull request, with its own model and API key (`anthropic`, or any OpenAI-compatible API). Switches: `review`, `security`, `secret-scan`, `fail-on`. Two comment levels, each with the failure case and the fix; repeats are not posted twice; no findings posts nothing. The pull request's code is never checked out, the model gets no tools, and fork PRs get no key. See `docs/PR_CHECK.md`.

Spawn counting fixes:

- A spawn you approve after the hook asked is now counted. Before, it ran uncounted and its stop marked a different agent as finished, so the running count drifted low. New `SubagentStart` hook (`scripts/hooks/subagent-start.js`) counts the approved spawn and ties the agent's id to it; `SubagentStop` frees that agent's own slot by id. A declined spawn still leaves no phantom agent. `budget.js status` lists such spawns as `asked`.
- Agents started in the same message are each counted: the spawn hooks take a lock file around the session state and write it with a rename. Before, hooks running at the same moment overwrote each other and more agents than `maxParallel` went through without a question.
- `AWK_DISABLE=agent-budget` no longer turns off the machine check and the plan gate. Each has its own switch (`machine-check`, `plan-gate`). The `minimal` profile keeps all three off, as before.

## 0.3.1

Review pass over 0.3.0; no new features.

- Plan lifecycle: the manager sets `Status: done` in `.agents/PLAN.md` after closeout, so the next goal is gated again instead of riding the first approval for the life of the repo. The `discover` and `plan` skills keep the template's `Status:` line; the plan-skill chat block is for projects without `.agents/`.
- Worktrees: the plan gate reads `PLAN.md` in the current checkout first, then the main checkout.
- Read-only agents with any prefix or hyphenated name (`ecc:code-reviewer`, `code-explorer`, `architect`, `analyzer`, `guide`) pass the plan gate; only agents that change things are gated.
- A spawn that ends in a question is no longer counted as running, so a declined spawn leaves no phantom agent that makes later checks ask too early.
- `planGate: "false"` or `0` in `.agents/config.json` turn the gate off; the session-start note about discovering first appears only when the gate is on.
- `low-tokens` (one agent at a time) gets one question from the budget check, not a second one from the machine check.
- Running agent sessions are detected by the command path (`claude`, `codex`, `gemini`, or node running `claude-code` / `gemini-cli`), paths with spaces included; the desktop app's helper processes and wrapper processes no longer count.
- Skill text aligned: one question at a time during discovery, batched once the plan runs; read the code yourself, an explorer only for dozens of file reads. New eval `discover-fires`. Templates, planner agent and docs mention `PLAN.md` and `budget.js machine`.

## 0.3.0

- Talk first, then build: new `discover` skill. The agent reads the code itself, restates the request, asks one question at a time with its recommendation, offers two or three approaches for the user to pick, writes a one-screen plan and waits for the user's yes. It lists the stop points where a running plan must wait for the user (scope choices, hard-to-undo actions, a broken plan, machine pressure) and decides the rest itself.
- Plan gate: `.agents/PLAN.md` (new template) holds the agreed plan. A worker sub-agent started before it says `Status: approved` asks the human; read-only helpers (explorer, planner, reviewer) are not gated. Off with `planGate: false`, `AWK_DISABLE=plan-gate` or the `minimal` profile.
- Machine check: `scripts/lib/resources.js` reads free memory (vm_stat on macOS, MemAvailable on Linux), CPU load and the coding-agent processes already running, and works out how many agents the machine can run at once. `budget.js machine` prints it; `budget.js plan` and `triage` cap parallel work by it; the spawn hook asks before a spawn would go over it and warns under high pressure; the session-start note shows it. New limits: `machineCheck`, `agentMemMB`, `memReserveMB`, `cpuPerAgent`. `AWK_MACHINE=off` turns it off for one shell.
- The `manager` skill now runs in a fixed order: resume, discover with the user, size and split, check the machine and the budget, get the yes, then spawn in waves and re-check the machine before each wave. `plan` and `delegate` point to the same steps; `low-tokens` also exports `discover`.

## 0.2.1

- Done gate: a Stop hook that, after code edits, requires a test run and a test file before the agent may finish; capped at two blocks per session. Only the `best` edition uses it (in the benchmarks it cost 20 to 90 percent more tokens on small tasks for no change in results, so `normal`, `auto` and `low-tokens` do not).
- README states plainly what the kit is (safety net, shared memory, hand-off) and what it is not (a measured gain in code quality or tokens), with the benchmark table.
- Benchmarks on real tasks in a small and a large project (`scripts/bench-real.js`, `bench-summary.js`, `docs/benchmarks/real-tasks.md`): no edition beat no kit beyond noise. Measured numbers moved from the README to `docs/BENCHMARK.md`; edition descriptions no longer claim better quality.

## 0.2.0

- `auto` edition and `budget.js triage --task "<request>"`: the kit estimates files, reads, parts and risk from the task text and the repo, then decides mode, model tier, agents and review.
- Loops: `loop` skill and `loop.js` (`start`, `check`, `step`, `status`, `stop`) with a round limit, a stuck detector and a clear DONE, CONTINUE or STOP verdict; `/loop` for recurring and watch jobs.
- Measured editions on one coding task: `docs/benchmarks/presets-coupons.md`.
- Editions (`lite`, `low-tokens`, `normal`, `best`), chosen at install: plugin option `preset`, `init --preset` (asks in a terminal), first question of the `init` skill, `preset` in `.agents/config.json`, `AWK_PRESET`. Each sets hook profile, spawn limits, reply style and a session note; `lite` and `low-tokens` install a compact `AGENTS.md`, export only core skills and add git hooks. `docs/EDITIONS.md`.
- `budget.js triage`: size the problem first (files, reads, parts, risk), then get mode, model tier, agent count and review; the manager and delegate skills start with it.
- `scripts/bench-presets.js` and a coupon fixture with hidden tests to compare editions against no kit.
- Less spend by default: the `manager` skill now starts with a triage (solo, one sub-agent, or several; risky code gets a reviewer), `delegate` defaults to solo, a hook warns when an `explorer` starts in a repo under `limits.smallRepoFiles` (400) tracked files, and 12 long skill and agent descriptions were shortened (always-loaded cost ~4.2k to ~3.8k tokens).
- Repo hygiene: tests for broken markdown links and version sync between `package.json` and `plugin.json`, `.editorconfig`, Dependabot for GitHub Actions, `repository` in `package.json`.
- Hook profiles `minimal` / `standard` / `strict` (`AWK_PROFILE`, plugin option `profile`, `profile` in `.agents/config.json`).
- `lessons` skill: record non-obvious causes in the right doc, without duplicates, and promote to a rule only when it recurs.
- Measured results in the README: a delegation micro-benchmark (the sub-agent cost about 6.7 times the tokens on a small search, no main-context saving), plugin eval results, and the always-loaded cost. `scripts/bench-delegation.js` reruns it; raw data in `docs/benchmarks/`. The `delegate` skill now tells agents to do `git grep`-sized searches themselves.
- Eval results: `closeout-fires` +1.00 and `delegate-fires` +1.00 against no plugin (1 run each). The delegate skill now sizes the plan and checks the limits first.
- CI actions moved to v7 (Node 24 runtime).
- Evals: the delegate and closeout graders now check kit-specific behaviour, so the with/without difference means something.
- Spawn budget: `limits` in `.agents/config.json`, a PreToolUse hook on the `Agent` tool that counts sub-agents, warns near a limit and asks the user when one would be crossed, a SubagentStop hook, and `budget.js plan|status|limits` for managers to check a plan before spawning. Verified end to end in Claude Code.
- New agents: `planner`, `test-writer`, `build-fixer`, `doc-updater`. New skills: `delegate` (small briefs, small reports, when not to spawn), `team-status`.
- Talking to the team: `msg.js roster`, an `instruction` message type (never an approval), and manager rules for relaying a user's instruction to any worker or stepping into a worker session.
- Agents for Codex and Cursor are generated from `agents/*.md` by `init` and `export-agents.js` (Codex and Cursor only; replaces the two hand-written Codex files).
- `npm run stats` (static footprint) and `scripts/session-stats.js` (real token numbers from a session transcript), `docs/BENCHMARK.md`.
- Windows, macOS and Linux: LF via `.gitattributes`, CRLF-tolerant parsers, Git Bash `/c/x` paths for `git -C`, real-path comparison, `git grep` in skills, a cross-platform test runner and a three-OS CI matrix.
- Community: code of conduct, issue and pull request templates, contributing guide.
- New `closer` agent and `closeout` skill: after the workers finish, split the feature into parts, hunt for missing or broken pieces, fix clear small gaps, ask the human only for real decisions, re-test, and send the manager a Closeout report (`msg.js` type `closeout`). The manager skill runs it before saying "done".
- Fix: protected-file and env-file checks missed edits when the tool passed a symlinked path (for example `/var` vs `/private/var` on macOS).
- `init` no longer adds a second copy of a doc the project already keeps elsewhere (matched by file name, any case). It links to the existing one and lists it under `existing`.
- `msg.js post` prints `posted: <header>` so it is not mistaken for a second copy of the message.

## 0.1.0

First release.

- Claude Code plugin with a marketplace in the same repo.
- 33 skills: setup and memory, multi-agent orchestration, everyday engineering, backend and data, frontend and apps, cloud and release, skill testing.
- 4 agents: reviewer, explorer, security-reviewer, qa-tester.
- Hooks: AI trailer block, secret scan, explicit staging, force push, protected branches, destructive DB commands, protected and env files, session-start notes (including after compaction).
- `init-project.js`: writes `AGENTS.md`, per-tool adapters (Claude, Codex, Cursor, Gemini, Copilot), `docs/context`, team rules, `.agents` state and the message tool.
- `export-skills.js`: copies skills for other agents.
- `git-guard.js`: tool-neutral commit checks.
- Tests (`node --test`) and behaviour evals (`claude plugin eval`).
- Quick start in the README and a step-by-step guide in `docs/INSTALL.md`.
