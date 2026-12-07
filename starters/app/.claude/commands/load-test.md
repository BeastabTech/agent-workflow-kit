---
description: Measure a route's latency with autocannon (p50, p99, req/s), before and after a change
argument-hint: <route, e.g. GET /v1/users>
---
Route: $ARGUMENTS

Follow `docs/TESTING.md` section 4.

1. Build and start in production mode with the per-address limit off (`npm run build`, then `GLOBAL_RATE_LIMIT_PER_MIN=0 DEV_MASTER_PASSWORD= NODE_ENV=production npm start`); for the full starter the database and Redis must be up (`npm run setup` once).
2. Get a token if the route needs one (the command is in the guide). Check the route has no `@RateLimit` that would turn the run into 429s; if it has, say so and ask before raising the limit for the run.
3. Run `npx autocannon -c 20 -d 10 ...` twice. If non-2xx is not 0, stop and report the errors instead of numbers.
4. Report a table: route, -c, -d, p50, p99, req/s, run 1 and run 2. If the user asked about a change, also before and after.
5. If p99 looks high, say the first thing to look at (database calls per request, a missing index, CPU work) and ask before changing anything. Stop the server you started.
