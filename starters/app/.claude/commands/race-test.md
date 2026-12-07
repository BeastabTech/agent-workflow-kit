---
description: Write a test that sends many requests at once and proves a rule holds, then fix if it fails
argument-hint: <route or rule, e.g. "POST /v1/orders: stock never below zero">
---
Target: $ARGUMENTS

Follow `docs/TESTING.md` section 3 and `docs/CONCURRENCY.md`.

1. Write the rule as one sentence that must hold however the requests interleave. Show it to the user if it was not given.
2. Add the case to `tests/e2e/concurrency.e2e-spec.ts` (create the file with the `inParallel` helper if it is missing): 20 requests at once, then check the answers and the stored data.
3. Run it five times. Report what happened.
4. If it passes at once, break the code on purpose to see it fail, then undo.
5. If it fails: name the fix from the table in `CONCURRENCY.md` (take the first that fits), show it in a few lines, and wait for the yes before changing code.
