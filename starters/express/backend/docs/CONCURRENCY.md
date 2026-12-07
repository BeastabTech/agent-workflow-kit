# Two requests at the same moment

How to find, fix and test a race in this project. Read it before you write code where two requests can change the same row, and when someone asks "what happens if two of these arrive together?".

## Why it happens in Node

JavaScript runs on one thread, so two lines of your code never run at the same time. But every `await` is a pause: the request waits for the database, and other requests run meanwhile. The database works on many connections at once.

So this is not safe:

```ts
const user = await prisma.user.findUnique({ where: { id } });   // 1. read
if (!user.isActive) throw new BadRequestException('Already off'); // 2. decide
await prisma.user.update({ where: { id }, data: { isActive: false } }); // 3. write
```

Two requests can both finish step 1 before either reaches step 3. Both pass the check. Both write. The name for this is **read, check, write**, and it is the cause of almost every race in an API.

The rule: **the check and the write must be one step.** The four ways below all do that.

## Which fix

| Situation | Fix | Where it is used here |
|---|---|---|
| One row, the condition fits in a `where` | Atomic write | `SessionService.rotate` |
| Two people edit the same thing from old data | Version column | not used yet, see below |
| Several rows must change together | Transaction with a row lock | not used yet, see below |
| Work outside the database, or "only one runner" | Lock key in `KvService` | `IdempotencyInterceptor` |
| The same request sent twice (double click, retry) | `@Idempotent()` | `POST /users` |
| A cache next to the database | Accept up to one cache lifetime, or mark plus `setNx` | `SessionService` (accepts) |

Start at the top. Take the first row that fits. A lock is the last choice, not the first.

### 1. Atomic write

Put the condition in the `where` of the write, and read how many rows changed.

```ts
const { count } = await prisma.session.updateMany({
  where: { id: sessionId, refreshTokenHash: oldHash, revokedAt: null }, // the check
  data: { refreshTokenHash: newHash },                                   // the write
});
if (count === 0) throw new UnauthorizedException(); // someone else was first
```

The database runs this as one statement. Of two requests, one gets `count: 1` and the other `count: 0`. Use `updateMany` even for one row: `update` throws when no row matches, `updateMany` tells you.

The same works for numbers: `where: { id, stock: { gte: quantity } }, data: { stock: { decrement: quantity } }`. Never read a number, change it in JavaScript, and write it back.

### 2. Version column (lost update)

Two admins open the same form. Both see the old values. Both save. The second save silently removes what the first one did.

The fix, in four changes:

1. `schema.prisma`: add `version Int @default(1)` to the model, then `npm run db:migrate:dev add_version`.
2. The response DTO returns `version`. The update DTO requires it (`@IsInt()`).
3. The service writes with the version in the `where` and adds one:
   ```ts
   const { count } = await prisma.user.updateMany({
     where: { id, version: dto.version },
     data: { name: dto.name, version: { increment: 1 }, ...auditUpdate(actor) },
   });
   if (count === 0) throw new ConflictException('Changed by someone else. Reload and try again.');
   ```
4. The frontend sends the `version` it loaded, and on 409 reloads the row and shows the message.

The test for this already exists and is switched off: `tests/e2e/concurrency.e2e-spec.ts`, "two people edit the same user". Remove `.skip` when you add the column.

### 3. Transaction with a row lock

When two or more rows must change together (move money from A to B, book a seat and take payment), one `where` is not enough.

```ts
await prisma.$transaction(async (tx) => {
  // Lock both rows, always in the same order (by id), so two transfers cannot wait for each other for ever.
  const [first, second] = [fromId, toId].sort();
  await tx.$queryRaw`SELECT id FROM "Account" WHERE id IN (${first}::uuid, ${second}::uuid) ORDER BY id FOR UPDATE`;
  const from = await tx.account.findUniqueOrThrow({ where: { id: fromId } });
  if (from.balance < amount) throw new BadRequestException('Not enough balance');
  await tx.account.update({ where: { id: fromId }, data: { balance: { decrement: amount } } });
  await tx.account.update({ where: { id: toId }, data: { balance: { increment: amount } } });
});
```

`FOR UPDATE` makes the second transaction wait at the `SELECT` until the first one has finished. Inside the transaction use `tx`, never `this.prisma`. Keep it short: no HTTP call, no email inside.

### 4. Lock key in KvService

For work that is not one database statement: calling a payment provider, building a report, a scheduled job that only one API copy should run.

```ts
const owner = randomUUID();
if (!(await kvService.setNx(`lock:report:${id}`, owner, 60_000))) throw new ConflictException('Already running');
try {
  await buildReport(id);
} finally {
  await kvService.delIfEquals(`lock:report:${id}`, owner); // only if it is still mine
}
```

The time (60 s here) must be longer than the work can take. Without Redis the lock is per process: with several API copies it needs Redis.

### 5. Cache and invalidation

A cache adds a race of its own. Request A reads the old row. An admin changes the row and deletes the cache key. Request A, a little late, writes the old value into the now empty cache. The old value stays until it expires.

What `SessionService` does: nothing special. The starter accepts this gap (eventually consistent): the old value lives at most `session.cacheTtlMs` (60 s), every key has a time limit, and the order is **database first, cache second**.

If a project cannot accept even that (money, permissions that must stop at once), close the gap like this:

- A change does not leave the key empty. It writes a short **mark** (for example an empty value for 5 seconds).
- A reader fills the cache with `setNx`, which does nothing when a key, mark included, is already there.

Then the late reader cannot put the old value back.

## Test flow

A test that sends one request after another cannot find a race. Send many at once, then check what must always be true.

1. **Name the rule.** One sentence that must hold however the requests interleave: "exactly one refresh wins", "a switched-off account has no working device", "stock never goes below zero".
2. **Write the parallel test first.** In `tests/e2e/concurrency.e2e-spec.ts`, with the helper that is already there:
   ```ts
   const results = await inParallel(20, () => api().post('/v1/orders').set(as(token)).send(body));
   expect(results.filter((r) => r.status === 201)).toHaveLength(1);
   expect(await db.order.count({ where: { productId } })).toBe(1); // check the database, not only the answers
   ```
3. **Run it several times.** A race does not show on every run.
   ```bash
   for i in 1 2 3 4 5; do npx jest --config tests/e2e/jest-e2e.json tests/e2e/concurrency -i || break; done
   ```
4. **See it fail.** If it passes at once, break the code on purpose (take the condition out of the `where`) and check that the test goes red. A race test that cannot fail proves nothing.
5. **Fix** with the first row of the table that fits.
6. **Run it several times again**, then the whole suite: `npm run check && npm run test:e2e`.

For a race inside one service, a unit spec can force the bad order exactly: make the fake database call wait (`mockImplementationOnce` returning a promise you release by hand), do the change, then let it go on.

## What the tests here cover

| Test (in `concurrency.e2e-spec.ts`) | Rule |
|---|---|
| 20 status updates on one user | none fails; the result is one of the values sent |
| ...then a final "off" | no device of that user still works |
| deactivation while the user sends requests | after it has answered, every request is 401 |
| role change while the user sends requests | after it has answered, every request has the new role |
| 20 refreshes with one token | exactly one gets a new pair |
| two people edit the same user | switched off: needs the version column |

## Limits to say out loud

- A user's name is "last write wins". That is a choice, not a bug: see the version column when it matters.
- Without Redis, locks, rate limits and the cache are per process. One API copy: fine. Several: set `REDIS_URL`.
- With several copies and no Redis, a revoke or role change reaches the other copies after at most `session.cacheTtlMs` (60 s).
- Twenty requests with one refresh token sign the user out everywhere: nineteen of them look like a stolen token. A client must send one refresh at a time.
