# Testing

Which test for which question, and how to run each. Paths start at the API folder (`backend/` in the full starter, the project root in lite).

| Question | Test | Where | Run |
|---|---|---|---|
| Is this rule right? | unit spec | `src/<area>/tests/<file>.spec.ts` | `npm test -- <name>` |
| Does the route work with guards, validation, database? | end to end | `tests/e2e/*.e2e-spec.ts` | `npm run test:e2e` |
| What if many requests come at once? | parallel end to end | `tests/e2e/concurrency.e2e-spec.ts` | below |
| Is it fast enough? | load test with autocannon | your terminal, numbers in the PR | below |

`npm run check` = type check, "every logic file has a spec", "no file over 200 lines", unit tests. Green before and after every change.

## 1. Unit spec

- One `describe` per function, one `it` per rule, named as a sentence: `'refuses a second refresh with the same token'`.
- Fake only the edge (database, clock, HTTP). Run the real service on top, so the spec checks the real rule.
- Edges every time: empty, one, the limit, one over the limit, someone else's row, a missing row.
- Spec first, see it red, then the code.

## 2. End to end

Real HTTP into the whole app (`setupApp`, guards, pipes, filter). For every route: happy path, 400 (bad body), 401 (no token), 403 (wrong role or not the owner), 404. Check the database after a write, not only the answer.

## 3. Many requests at once

Use when two requests can change the same thing: a status, a stock count, a balance, "only once".

1. Name the rule in one sentence that must hold however the requests interleave: "exactly one wins", "never below zero".
2. Send them together and check the rule, in the database too:
   ```ts
   const inParallel = <T>(n: number, fn: (i: number) => PromiseLike<T>) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
   const results = await inParallel(20, () => api().post('/v1/orders').set(as(token)).send(body));
   expect(results.filter((r) => r.status === 201)).toHaveLength(1);
   ```
3. Run it five times; a race does not show on every run:
   ```bash
   for i in 1 2 3 4 5; do npx jest --config tests/e2e/jest-e2e.json concurrency -i || break; done
   ```
4. See it fail: remove the fix (for example the condition in the `where`) and check it goes red.
5. Fixes and their order: `CONCURRENCY.md`.

## 4. Latency with autocannon

Measure before you say "fast" or "slow", and compare before and after a change. Nothing to install: `npx` fetches autocannon.

```bash
npm run build && NODE_ENV=production npm start     # measure the build, not the watch mode
# another terminal
npx autocannon -c 20 -d 10 http://localhost:3000/v1/health/live
```

`-c` connections at once, `-d` seconds. A route that needs a token:

```bash
TOKEN=$(curl -s localhost:3000/v1/auth/login -H 'content-type: application/json' \
  -d '{"email":"admin@example.com","password":"Password123!"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.accessToken')
npx autocannon -c 20 -d 10 -H "authorization: Bearer $TOKEN" http://localhost:3000/v1/users
```

A POST: `-m POST -H 'content-type: application/json' -b '{"name":"x"}'`. With `@Idempotent()` routes, every request needs its own key, so measure those with a small script instead.

What to read and write down:

| Number | Meaning |
|---|---|
| Latency p50 | a normal request |
| Latency p99 | the slow ones: users feel this |
| Req/Sec avg | how many per second this one process serves |
| non-2xx | must be 0, otherwise you measured errors (rate limit, 401) |

Write the result as a small table in the PR: route, `-c`, `-d`, p50, p99, req/s, before and after. Same machine, same data, run each twice. Rate limits answer 429 under load, because every request comes from one address. Start the server with `GLOBAL_RATE_LIMIT_PER_MIN=0` for the run (`GLOBAL_RATE_LIMIT_PER_MIN=0 DEV_MASTER_PASSWORD= NODE_ENV=production npm start`; production mode refuses the dev-only password from `.env`, so the command empties it). For a route with its own `@RateLimit`, measure another route or raise its limit in `constants` for the run only.

When p99 is high: count database calls per request first (a query in a loop, a missing index), then the cache, then CPU work (`CPU_HEAVY.md`). Change one thing, measure again.
