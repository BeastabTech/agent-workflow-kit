---
description: Build the approved plan one slice at a time, test first, and stop after each slice
argument-hint: [slice number, optional]
---
Build from `.agents/PLAN.md`. If it is missing or not `Status: approved`, stop and run the `/feature` flow first. $ARGUMENTS

For the next slice only (or the one named above):

1. Write the spec first, in the `tests/` folder next to the file it tests. Run it, see it fail.
2. Write the smallest code that makes it pass. Follow `docs/HOW_WE_BUILD.md`: reuse `common-libs`, values in constants, files under 200 lines split by what they do, no extra layers.
3. Run `npm run check`; for a route also `npm run test:e2e` (happy path, 400, 401, 403, 404).
4. When the slice is something a person uses (slice 1 always is), run the app with demo data and walk the plan's Demo; note what you saw.
5. Report: files added or changed, the test result line, the demo result, which Requirements rows are now delivered, anything you decided on your own and why, the next slice. Then stop.

Stop earlier and ask if the slice needs something the plan does not cover: a new package, a new environment variable, a change in `common-libs/`, a change that breaks what runs today, or a test you want to change to get green.
