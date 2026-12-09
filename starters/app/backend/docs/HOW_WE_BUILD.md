# How we build here

For every person and agent who adds or changes something in this project. Short on purpose: read it once, then open the other guides only when the task needs them.

Paths below start at the API folder: `backend/` in the full starter, the project root in lite.

## The flow for every feature or change

1. **Read first.** Find what already exists for the job: `src/common-libs/` (each folder has an `index.ts`), the closest module in `src/modules/`, `common-libs/constants`. Reuse before you write.
2. **Ask, with options.** One message: what you understood, every thing the user asked for (in their words), at most three open questions (numbered, each with your recommended answer), every other open point as `Assumed: <x>`, and two or three ways to build it, each with its cost, and the one you recommend. Wait for the answer.
3. **Plan, get the yes.** One screen: what was asked (each item gets a slice), tables and fields, routes and who may call each, rules, the tests you will write, the demo, what is out of scope (only what the user did not ask for). Build nothing before the yes. Nothing the user asked for is dropped or put off without their typed yes.
4. **Build one slice at a time, test first.** Slice 1 is the whole asked flow working end to end in its thinnest form (for tickets: create, see availability, hold, buy); hardening and extras come after. Spec red, code, spec green, then the next slice. After each slice: what changed (files), the test line, what is next.
5. **Prove it.** `npm run check && npm run test:e2e`. Add a parallel test when two requests can collide, a latency number when speed matters (`TESTING.md`). Then run the app with demo data and walk the asked flow as each role; green tests without that walk is "done except demo".
6. **Report.** Each thing the user asked for: delivered (evidence) or deferred (their yes). What you chose without asking and why, what is not done.

A change that is obvious and small (a typo, a renamed variable, one field the plan already named): do it and say what you did.

## Stop and ask, with your recommendation

- Anything that breaks what runs today: a renamed or removed route, response field or enum value, a column made required, a changed default. Say who is affected and offer the additive way first (new optional field, new route, nullable column).
- A new package, a new environment variable, a change in `common-libs/`.
- A rule the plan did not cover; who may see or change other people's data; delete or mark as deleted.
- A test you want to change or remove to get green.

## Code style

- **Small files.** 200 lines at most for a source file (`npm run check` fails above it). Split by what the parts do: rules in the service, mapping in a `*.mapper.ts`, a pure calculation in its own file, a query builder next to the service. Never split in the middle of one idea. Example: `common-libs/redis/kv.service.ts` (Redis or memory, recovery) and `memory-store.ts` (the map with expiry).
- **One job per function.** The name says what it returns or does. If the name needs "and", it is two functions.
- **Constants, not magic numbers.** Times, limits, sizes, key names: in `common-libs/constants/index.ts` with a default, read with `config.get('group.name')`. An environment variable only when a deployment may need another value; then also in `.env.example` and the environment check.
- **Reuse.** Lists use `common-libs/utils/pagination`; errors are Nest exceptions; handlers return plain data (the interceptor wraps it); calls to other services go through one `CircuitBreaker` each.
- **No over-engineering.** No interface, base class, factory or generic helper until a second real use exists. No option nobody asked for. Plain code that a new person reads once and understands.
- **Logs.** `private readonly logger = new Logger(MyService.name)`. setupApp installs `common-libs/logger`, which masks every line: tokens, secrets and full emails never reach a log, and each line names its service. Never log a token or password on purpose anyway.
- **Comments say why**, not what. A file starts with one short comment saying what it is for.
- **Thin controllers.** Routes, DTOs and guards in the controller; every rule in the service, where a spec can reach it.

## Tests

- A spec for every file with logic, in the `tests/` folder next to it (`npm run check` fails otherwise).
- Write the spec first and see it fail. A test that never failed proves nothing.
- End to end for every route: happy path, 400, 401, 403, 404.
- Two requests at once, and speed: `TESTING.md`.

## Guides, read when the task needs them

| Task | Read |
|---|---|
| Unit, end-to-end, parallel and latency tests | `docs/TESTING.md` |
| Two requests can change the same row (status, stock, balance, "only once") | `docs/CONCURRENCY.md` |
| A big file, an import, a report, a long calculation | `docs/CPU_HEAVY.md` |
| Folder layout, module example, commands | `README.md` |

Some examples in these guides name files of the full starter (sessions, Prisma). In lite they exist only after `starter add <piece>` or a move to the full starter.
