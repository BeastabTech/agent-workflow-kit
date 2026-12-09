# __APP_NAME__: agent index

API built from the agent-workflow-kit lite starter. Read this first, then open only what the task needs.

## This project (starter)

- **Before any feature or change:** read `docs/HOW_WE_BUILD.md`. Read the code first and reuse `src/common-libs`. Ask with two or three options and your recommendation, write a one-screen plan, and wait for the user's yes. Slice 1 is the whole asked flow working end to end in its thinnest form; then build the rest one slice at a time, test first, and stop after each slice. Nothing the user asked for is dropped or put off without their yes, and "done" needs the flow shown working in the running app.
- **Never break what runs today** (routes, response fields, columns, defaults) without the user's yes. Offer the additive way first.
- **Small and plain:** files under 200 lines, split by what they do; values in `common-libs/constants`; no layer without a second real use.
- **Green before and after:** `npm run check && npm run test:e2e`.
- **Commands** (`.claude/commands/`; in another tool, open the file and follow it): `/feature <idea>` options and plan, `/build` next slice, `/change <requirement>` impact first, `/race-test <route>` many requests at once, `/load-test <route>` latency with autocannon, `/check-work` review before done.

| Task | Open |
|---|---|
| Layout, module example, commands | `README.md` |
| Tests: unit, end to end, parallel, latency | `docs/TESTING.md` |
| Two requests can change the same row | `docs/CONCURRENCY.md` |
| Big file, import, long calculation | `docs/CPU_HEAVY.md` |
