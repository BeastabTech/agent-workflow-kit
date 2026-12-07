# __APP_NAME__

Small API starter: Express 5 and TypeScript, nothing else to run. No Docker, no database, no login until you add them. Same layout and answer shape as the NestJS starters, without decorators or dependency injection: every step a request takes is a plain function you can read and put a breakpoint in.

## Start

Needs Node 20.12 or newer.

```bash
npm install
npm run check && npm run test:e2e   # green before you change anything
npm run start:dev                   # http://localhost:3000/v1/health
```

| Command | What it does |
|---|---|
| `npm run check` | Type check, "every file has a spec" and "no file over 200 lines" checks, unit tests |
| `npm run test:e2e` | Real HTTP requests against the whole app |
| `npm test -- --watch` | Unit tests again on every save |
| `npm run start:debug` | Like `start:dev`, with the debugger on port 9229 |
| `npm run build && npm start` | Compiled, as in production |

## Debugging

- **VS Code:** open the folder, Run and Debug, pick **API (breakpoints in src)**. Breakpoints in `.ts` files work; no build needed. **Unit test of the open file** and **End-to-end tests** do the same for tests.
- **Any other tool:** `npm run start:debug`, then attach a Node debugger to `localhost:9229` (Chrome: `chrome://inspect`).
- **Follow one request:** every answer has an `x-request-id` header, and the log line of that request carries the same id. A 500 logs its stack with that id.
- **Where a request goes:** `src/app.ts`, top to bottom. It is the whole path: headers, CORS, request log, rate limit, JSON body, the module's routes, "not found", the error handler.

## Working with an agent

`AGENTS.md` (and `CLAUDE.md`, which loads it) holds the short rules; `docs/HOW_WE_BUILD.md` holds the full way of working. The flow: the agent reads the code, asks with two or three options, writes a plan, waits for your yes, then builds one slice at a time, test first.

| Command | Use it to |
|---|---|
| `/feature <idea>` | start: questions, options with a recommendation, then the plan in `.agents/PLAN.md` |
| `/build` | build the next slice of the approved plan, spec first, then stop |
| `/change <new requirement>` | see what it touches and breaks before anything is edited |
| `/race-test <route or rule>` | prove a rule holds when 20 requests come at once |
| `/load-test <route>` | p50, p99 and requests per second with autocannon, before and after |
| `/check-work` | review the change against the rules before calling it done |

The commands are files in `.claude/commands/`; another agent tool can be told to open one and follow it. Some of their examples name NestJS files; here the same step is a function in a module's `*.service.ts` or `*.routes.ts`.

## Where things are

```
src/
  main.ts                    three lines: calls bootstrap()
  app.ts                     createApp(config): every middleware and router, in the order a request meets them
  common-libs/               shared building blocks, each folder has an index.ts
    bootstrap/               reads .env, checks it, starts the server, closes it on SIGTERM
    constants/               every setting, grouped; the only file that reads process.env
    validation/              parse(schema, value) for input (zod); environment check at start
    api-response/            ok(res, data), HttpError + notFound()/conflict()/..., the one error handler
    rate-limit/              rateLimit(rule): 429 + Retry-After; FixedWindowCounter in memory
    logger/                  createLogger(area): one line per event, secrets hidden; request id + log per request
    cors/                    allowed browser origins
    utils/                   circuit-breaker.ts, pagination.ts
    <area>/tests/            the specs of that area
  modules/
    health/
    <name>/                  <name>.routes.ts (URLs, middleware), <name>.controller.ts (thin),
                             <name>.service.ts (rules and data), <name>.schemas.ts (zod), tests/
tests/e2e/                   end-to-end tests
docs/                        HOW_WE_BUILD.md (start here), TESTING.md, CONCURRENCY.md, CPU_HEAVY.md
.vscode/launch.json          debug the API, one unit test file, or the end-to-end tests
```

Every answer has the same shape, errors too (`"status": "fail"`):

```json
{ "statusCode": 200, "status": "success", "message": "Success", "data": { } }
```

## What is already safe

| Concern | Where | Setting |
|---|---|---|
| Too many requests from one address, every route (429, `Retry-After`) | `rate-limit/`, first in `app.ts` | `GLOBAL_RATE_LIMIT_PER_MIN` (300; 0 = off) |
| A stricter limit on one route (login, "send me a link") | `rateLimit({ name, points, windowSec, key })` on the route | `rateLimit` in constants |
| Real caller address behind a proxy | `app.set('trust proxy', n)` in `app.ts` | `TRUST_PROXY_HOPS` (0) |
| Safe browser headers, no `X-Powered-By` | `helmet()` | |
| Which pages may call the API | `cors/` | `CORS_WHITELIST` |
| Huge or broken JSON bodies (413, 400) | `express.json({ limit })`, error handler | `app.bodyLimit` (100kb) |
| Bug text shown to callers | error handler: only outside production | `NODE_ENV` |
| Tokens and passwords in logs | `redact()` in the logger | |
| A wrong setting found on the first request instead of at start | `checkEnvironment` | |
| Requests cut off by a deploy | `closeOnSignal`: finish running requests on SIGTERM | `app.shutdownGraceMs` |

The rate limit counts in memory, per process. With several copies of the API, back `FixedWindowCounter` with Redis (same `hit()`; `INCR` and `PEXPIRE` in one script).

## Add a feature

Test first, one small step at a time. Example: `notes` kept in memory.

1. **Spec** `src/modules/notes/tests/notes.service.spec.ts`: write what must be true, run it, see it fail.
2. **Service** `src/modules/notes/notes.service.ts`: the rules and the data. No `req` or `res` in here.
3. **Schemas** `notes.schemas.ts`, **controller** `notes.controller.ts`, **routes** `notes.routes.ts`; create the service and mount the routes in `app.ts`.
4. **End to end** in `tests/e2e/app.e2e-spec.ts`: happy path, 400, 404, and two requests at once where they can collide.
5. `npm run check && npm run test:e2e`.

```ts
// notes.schemas.ts: what a route accepts, and the types that come out of it
export const createNoteBody = z.object({ title: z.string().trim().min(1).max(200) });
export type CreateNote = z.infer<typeof createNoteBody>;

// notes.service.ts: data in a Map behind the service, so swapping in a database later changes this file only
export class NotesService {
  private readonly notes = new Map<string, Note>();

  create(input: CreateNote): Note {
    const note: Note = { id: randomUUID(), title: input.title, createdAt: new Date() };
    this.notes.set(note.id, note);
    return note;
  }

  get(id: string): Note {
    const note = this.notes.get(id);
    if (!note) throw notFound('Note not found');
    return note;
  }
}

// notes.controller.ts: thin. Check the input, call the service, answer.
export const notesController = (notes: NotesService) => ({
  create: (req: Request, res: Response) => ok(res, notes.create(parse(createNoteBody, req.body)), { statusCode: 201 }),
  get: (req: Request, res: Response) => ok(res, notes.get(parse(z.string().uuid(), req.params.id))),
});

// notes.routes.ts: URLs and the middleware each one runs
export function notesRoutes({ notes }: { notes: NotesService }): Router {
  const c = notesController(notes);
  const router = Router();
  router.post('/', c.create);
  router.get('/:id', c.get);
  return router;
}

// app.ts
const notes = new NotesService();
app.use('/v1/notes', notesRoutes({ notes }));
```

Express 5 sends an error thrown in a handler, or a rejected `async` handler, to the error handler by itself: no `try/catch` and no `next(err)` in controllers.

## When a requirement changes

1. Say what the change breaks before touching code: which rule, which test.
2. Change or add the test first; see it fail.
3. Make the smallest change that turns it green. If the change does not fit the current shape, say so and reshape in a separate step with the tests green.
4. Run everything again.

## Two requests at the same moment

Node runs one piece of JavaScript at a time, so code between two `await`s cannot be interrupted. A race needs an `await` between reading a value and writing it back. Where there is one:

| Tool | Use when |
|---|---|
| No `await` between check and write | data is in memory in this process |
| `UPDATE ... WHERE id = ? AND version = ?` (or `AND used = 0`), then check the changed row count | two callers may change the same row |
| A unique key in the store | duplicates must be impossible |
| A lock key in Redis (`SET NX PX`, delete only if still yours) | only one caller may do this at a time, across several API copies |

Test it: send both requests with `Promise.all` and assert the outcome (exactly one 201, the other 409), not the timing.

**Never block the server thread.** `readFileSync`, `execSync`, `Atomics.wait` and `pbkdf2Sync` in a request stop every other request until they finish. Use the `await` versions, or a worker (`docs/CPU_HEAVY.md`).

## Rules

A spec for every file with logic, in the `tests/` folder next to that file. Controllers stay thin. Settings come from `constants()` and reach a service through its constructor; only `common-libs/constants` reads `process.env`. Modules import shared code as `common-libs/...`. Comments say why.
