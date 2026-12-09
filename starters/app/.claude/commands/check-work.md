---
description: Review the current change against the project rules before calling it done
---
Review what changed (`git diff` and new files) against `docs/HOW_WE_BUILD.md`. Do not fix yet; list findings.

Check:
- Asked vs delivered: every Requirements row in `.agents/PLAN.md` (or every thing in the user's request) is delivered with evidence or deferred with the user's quoted yes. A missing row is the first finding.
- Run `npm run check` and `npm run test:e2e`; quote the result lines.
- Demo: run the app with demo data and walk the asked flow as each role. Not run = "done except demo".
- Every file with logic has a spec in the `tests/` folder next to it; every new route has 400, 401, 403, 404 cases.
- No file over 200 lines; a long one is split by what its parts do.
- No number, time, limit or key name written inline that belongs in `common-libs/constants`.
- Nothing rebuilt that `common-libs` already has (pagination, KvService, CircuitBreaker, audit, exceptions).
- No layer, interface or option without a second real use.
- Nothing that breaks current callers or data without the user's yes.
- Queries limited to what the caller may see.
- If two requests can collide: is there a parallel test?

Answer with a short list: problem, file:line, suggested fix, most serious first. Then ask which to fix.
