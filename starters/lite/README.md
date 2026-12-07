# __APP_NAME__

Small API starter: NestJS 10 and TypeScript, nothing else to run. No Docker, no database, no login until you add them. Same layout and code style as the full starter, so everything added later lands in a known place.

## Start

Needs Node 20 or newer.

```bash
npm install
npm run check && npm run test:e2e   # green before you change anything
npm run start:dev                   # http://localhost:3000/v1/health   docs: /docs
```

| Command | What it does |
|---|---|
| `npm run check` | Type check, "every file has a spec" and "no file over 200 lines" checks, unit tests |
| `npm run test:e2e` | Real HTTP requests against the whole app |
| `npm test -- --watch` | Unit tests again on every save |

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

The commands are files in `.claude/commands/`; another agent tool can be told to open one and follow it.

## Where things are

```
src/
  main.ts                    three lines: calls bootstrap()
  app.module.ts              ConfigModule, modules, global guards, interceptor, error filter
  common-libs/               shared building blocks, each folder has an index.ts
    bootstrap/               setupApp (helmet, CORS, validation, /v1, Swagger) and bootstrap()
    constants/               every setting, grouped; the only file that reads process.env
    validation/              validation pipe; environment check at boot
    api-response/            response shape, response interceptor, the one error filter
    swagger/, cors/          API docs and allowed origins
    utils/                   circuit-breaker.ts, pagination.ts
    <area>/tests/            the specs of that area
  modules/
    health/
    <name>/                  <name>.controller.ts (thin), <name>.service.ts (rules and data),
                             <name>.module.ts, dto/, tests/
tests/e2e/                   end-to-end tests
docs/                        HOW_WE_BUILD.md (start here), TESTING.md, CONCURRENCY.md, CPU_HEAVY.md
```

Every answer has the same shape, errors too (`"status": "fail"`):

```json
{ "statusCode": 200, "status": "success", "message": "Success", "data": { } }
```

## Add a building block when you need it

```bash
npx @beastab/agent-workflow-kit starter add kv            # KvService (get, set, setNx, incrWithTtl, delIfEquals) + @RateLimit
npx @beastab/agent-workflow-kit starter add idempotency   # @Idempotent(); brings kv with it
npx @beastab/agent-workflow-kit starter add auth-header   # caller from the x-user-id header: HeaderAuthGuard, @Public(), @User()
```

Each command copies the files (the same ones the full starter uses) and prints the lines to add to `app.module.ts`. None needs Docker: without `REDIS_URL`, `KvService` keeps its data in memory. For a real database and real login, start from the full starter instead (`starter <dir>` without `--lite`).

Already here: `CircuitBreaker` (`common-libs/utils/circuit-breaker.ts`) for calls to something that can fail, and `clampLimit` / `decodeCursor` / `toPage` (`common-libs/utils/pagination.ts`) for lists.

## Add a feature

Test first, one small step at a time. Example: `items` kept in memory.

1. **Spec** `src/modules/items/tests/item.service.spec.ts`: write what must be true, run it, see it fail.
2. **Service** `src/modules/items/item.service.ts`: the rules and the data.
3. **DTO** `src/modules/items/dto/item.dto.ts`, **controller**, **module**; add the module to `app.module.ts`.
4. **End to end** in `tests/e2e/app.e2e-spec.ts`: happy path, 400, 404, and two requests at once where they can collide.
5. `npm run check && npm run test:e2e`.

```ts
// item.service.ts: data in a Map behind the service, so swapping in a database later changes this file only
@Injectable()
export class ItemService {
  private readonly items = new Map<string, Item>();

  create(dto: CreateItemDto): Item {
    const item: Item = { id: randomUUID(), title: dto.title, version: 1, createdAt: new Date() };
    this.items.set(item.id, item);
    return item;
  }

  get(id: string): Item {
    const item = this.items.get(id);
    if (!item) throw new NotFoundException('Item not found');
    return item;
  }
}

// item.controller.ts: thin, one line per route
@ApiTags('Items')
@Controller({ path: 'items', version: '1' })
export class ItemController {
  constructor(private readonly itemService: ItemService) {}

  @Post('')
  create(@Body() dto: CreateItemDto): Item {
    return this.itemService.create(dto);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string): Item {
    return this.itemService.get(id);
  }
}
```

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
| A `version` on the record: update only if it is unchanged, else 409 | two callers may edit the same record |
| `KvService.setNx(key, ...)` then `delIfEquals` | only one caller may do this at a time, also across several API copies |
| `@Idempotent()` | the same action may be sent twice |
| A unique key in the store | duplicates must be impossible |

Test it: send both requests with `Promise.all` and assert the outcome (exactly one 201, the other 409), not the timing.

## Rules

A spec for every file with logic, in the `tests/` folder next to that file. Controllers stay thin. Settings are read with `config.get('group.name')`; only `common-libs/constants` reads `process.env`. Modules import shared code as `common-libs/...`. Comments say why.
