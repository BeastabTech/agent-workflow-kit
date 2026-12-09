# __APP_NAME__: agent index

API built from the agent-workflow-kit Express starter (full). Read this first, then open only what the task needs.

## This project (starter)

- **Before any feature or change:** read `backend/docs/HOW_WE_BUILD.md`. Read the code first and reuse `backend/src/common-libs`. Ask with two or three options and your recommendation, write a one-screen plan, and wait for the user's yes. Slice 1 is the whole asked flow working end to end in its thinnest form; then build the rest one slice at a time, test first, and stop after each slice. Nothing the user asked for is dropped or put off without their yes, and "done" needs the flow shown working in the running app.
- **Never break what runs today** (routes, response fields, columns, defaults) without the user's yes. Offer the additive way first.
- **Small and plain:** files under 200 lines, split by what they do; values in `common-libs/constants`; no layer without a second real use. Express 5, no framework on top: a module is `routes`, `controller`, `service`, `schemas`, wired in `backend/src/app.ts`; protection is middleware on the route (`guard()`, `limit()`, `idempotent()`).
- **Never block the server thread** in request code (`*Sync` calls, `Atomics.wait`). Errors are thrown as `HttpError` (`notFound()`, `conflict()`, ...); handlers answer with `ok(res, data)`.
- **A route changes, `backend/openapi.json` changes in the same commit:** the frontend types come from it, and an end-to-end test fails when a path in it is not a real route.
- **Green before and after:** `npm run check && npm run test:e2e`.
- **Commands** (`.claude/commands/`; in another tool, open the file and follow it): `/feature <idea>` options and plan, `/build` next slice, `/change <requirement>` impact first, `/race-test <route>` many requests at once, `/load-test <route>` latency with autocannon, `/check-work` review before done.

| Task | Open |
|---|---|
| Layout, module example, debugging, commands | `README.md` |
| Tests: unit, end to end, parallel, latency | `backend/docs/TESTING.md` |
| Two requests can change the same row | `backend/docs/CONCURRENCY.md` |
| Big file, import, long calculation | `backend/docs/CPU_HEAVY.md` |
