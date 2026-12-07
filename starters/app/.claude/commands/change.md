---
description: A requirement changed - show what it touches and breaks, offer ways, wait before editing
argument-hint: <the new requirement>
---
New requirement: $ARGUMENTS

Do not edit yet.

1. Find what it touches: tables, routes, response fields, rules, tests, frontend calls if there is a frontend.
2. Answer in one message:
   - Which tests will change and why (a test changed to get green is a decision for the user).
   - What breaks for current callers or current data. Offer the backward compatible way first (optional field, new route, nullable column, a default), and the breaking way only with who is affected.
   - Two ways at most, your recommendation first.
3. Wait for the yes, then update `.agents/PLAN.md` and build with `/build`.
