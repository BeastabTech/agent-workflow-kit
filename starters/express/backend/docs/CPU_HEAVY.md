# Heavy work: files, CPU, threads and processes

How to build a feature that reads a big file or does long calculations, without making the API slow for everyone. Read it before you build an import, an export, a report, image or PDF work, or anything that loops over many rows.

## The one thing to know

Node runs your JavaScript on **one thread**. While a function is calculating, nothing else runs: no other request, no health check, no timer. Waiting (`await` on the database, a file, the network) is free, because Node hands the thread to someone else. Calculating is not.

- Waiting for something: **I/O-bound**. `async`/`await` is all you need.
- Calculating: **CPU-bound**. More than about 50 ms in one go, and it must leave the main thread.

## Which tool

| The work | Use | Why |
|---|---|---|
| Many database or HTTP calls | `await`, `Promise.all` in batches | It is waiting, not calculating |
| A big file (CSV, JSON lines, a log) | **Stream**: read a piece, handle it, read the next | Memory stays small; each `await` lets other requests run |
| Calculation under ~50 ms | Do it inline | Moving it costs more than it saves |
| Calculation over ~50 ms (parse, hash, compress, resize, compute a report) | **Worker thread** | Runs on another core; the API keeps answering |
| Another program (ffmpeg, a Python script, a CLI tool) | **Child process**, `execFile` or `spawn` | Different program, own memory; if it crashes the API lives |
| Must survive a restart, retry, or run later | **Job table plus a worker process** | Threads and child processes die with the API |
| More requests per second | More API copies (containers) | Not threads: this is about traffic, not about one heavy task |

Start at the top. Most "heavy" features are a big file, and a stream is enough.

## Flow 1: a big CSV import (stream)

A request must not wait for a long import. Answer at once, work in the background, let the client ask for progress.

```
POST /v1/imports          -> 202 { id }           save the file, start the work, answer at once
GET  /v1/imports/:id      -> { status, done, failed, errors[] }
```

Files, in the layout of this project:

```
modules/imports/
  import.controller.ts        thin: POST and GET
  import.service.ts           starts the import, keeps progress in KvService
  csv/parse-row.ts            pure: one line in, { ok, value } or { ok: false, error } out
  dto/import.dto.ts
  tests/parse-row.spec.ts     most of the tests are here
  tests/import.service.spec.ts
```

The loop:

```ts
import { createReadStream } from 'fs';
import { createInterface } from 'readline';

const BATCH = 500;

async function importFile(path: string, onProgress: (done: number) => Promise<void>): Promise<void> {
  const lines = createInterface({ input: createReadStream(path), crlfDelay: Infinity }); // one line at a time, never the whole file
  let batch: NewUser[] = [];
  let done = 0;
  let first = true;
  for await (const line of lines) {
    if (first) { first = false; continue; } // header
    if (!line.trim()) continue;
    const row = parseRow(line);
    if (row.ok) batch.push(row.value);
    if (batch.length === BATCH) {
      await prisma.user.createMany({ data: batch, skipDuplicates: true }); // one query for 500 rows
      done += batch.length;
      batch = [];
      await onProgress(done); // the awaits here are where other requests get their turn
    }
  }
  if (batch.length) await prisma.user.createMany({ data: batch, skipDuplicates: true });
}
```

Rules:

- **Never** `readFileSync` or `file.toString()` on an upload. A 500 MB file would need 500 MB of memory and freeze the API while it is split.
- **Batches**, not one `create` per row: 500 rows in one `createMany`.
- **Limit the upload size** and check the file type before you start.
- A bad row is recorded with its line number and the import goes on. Decide with the user whether one bad row stops everything.
- `line.split(',')` is only right for simple files. A real CSV has quotes, commas inside quotes and line breaks inside quotes. For those, add a parser package (ask the user first: it is a new dependency) and keep the same loop.
- Progress goes in `KvService` with a time limit. If the result must survive a restart, use a job table (Flow 4).
- Two imports of the same file at once: guard with a lock key, see `docs/CONCURRENCY.md`.

## Flow 2: long calculation (worker thread)

Three small files. The heavy function is **pure**: values in, value out, no database, no `this`.

```
modules/reports/
  report.calc.ts              the pure function
  report.worker.ts            four lines: call it, post the answer
  tests/report.calc.spec.ts   tests the function directly, no thread needed
common-libs/utils/
  run-in-worker.ts            the helper below, written once
  ../tests/run-in-worker.spec.ts
```

`report.worker.ts`:

```ts
import { parentPort, workerData } from 'worker_threads';
import { buildReport } from './report.calc';

parentPort?.postMessage(buildReport(workerData));
```

`common-libs/utils/run-in-worker.ts`:

```ts
import { Worker } from 'worker_threads';

/** Run a worker file on another thread and wait for its one answer. Rejects on error, on a crash, and after timeoutMs. */
export function runInWorker<In, Out>(file: string, input: In, timeoutMs = 30_000): Promise<Out> {
  // Tests run the .ts file, so the thread needs the TypeScript loader. The built app runs .js and needs nothing.
  const worker = new Worker(file, { workerData: input, execArgv: file.endsWith('.ts') ? ['-r', 'ts-node/register/transpile-only'] : [] });
  return new Promise<Out>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Worker timed out after ${timeoutMs} ms`)); // first: the exit below would otherwise report "stopped with code 1"
      void worker.terminate();
    }, timeoutMs);
    worker.once('message', (out: Out) => resolve(out));
    worker.once('error', reject);
    worker.once('exit', (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(`Worker stopped with code ${code}`));
    });
  });
}
```

The call, from a service:

```ts
import { extname, join } from 'path';

const file = join(__dirname, `report.worker${extname(__filename)}`); // .ts under jest, .js in the build
const report = await runInWorker<ReportInput, Report>(file, input);
```

Rules:

- Data crosses to the thread as a **copy**. Send ids and plain values, not a Prisma client, a request or a class instance.
- The worker file and what it imports use **relative imports** (`./report.calc`), not `common-libs/...`: the thread does not know the path aliases under jest.
- A thread costs about 30 to 50 ms to start. For one long task per request that is fine. For many small tasks, do not start one each time: keep a small fixed set (cores minus one) and queue the rest. Add that only when a measurement shows the need.
- Always a timeout. A thread that never answers must not hold a request for ever.
- A worker thread shares the process: if it uses all the memory, the API dies too. For work you do not trust, use a child process.

## Flow 3: another program (child process)

```ts
import { execFile } from 'child_process';
import { promisify } from 'util';

const run = promisify(execFile);
const { stdout } = await run('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', filePath], { timeout: 30_000, maxBuffer: 5 * 1024 * 1024 });
```

- `execFile` or `spawn` with the arguments as an **array**. Never `exec` with a string built from user input: `; rm -rf` in a file name would run.
- `spawn` when the output is large or you want it piece by piece (it gives streams). `execFile` when you want the whole answer at the end.
- `fork` starts another Node script with a message channel. Use it for a long-lived helper process; for a calculation, a worker thread is lighter.
- Always `timeout`, and check the exit code.
- The program must exist in the Docker image: add it to `backend/Dockerfile`.

## Flow 4: it must survive a restart (job table)

A thread or a child process dies when the API restarts. When that is not acceptable:

1. A `Job` table: `id, type, payload, status (PENDING, RUNNING, DONE, FAILED), attempts, error`, plus the audit fields.
2. The request only inserts a `PENDING` row and answers 202.
3. A worker loop takes one job at a time with an atomic write, so two workers never take the same one:
   ```ts
   const { count } = await prisma.job.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'RUNNING' } });
   if (count === 0) return; // another worker has it
   ```
4. On success `DONE`, on error `attempts + 1` and back to `PENDING` until a limit, then `FAILED`.

A queue product (Redis based or a message broker) does the same with more features. It is a new piece of infrastructure: propose it to the user, do not add it on your own.

## Test flow

1. **The pure function**: plain unit spec, many cases, no thread. This is where the logic is tested.
2. **The stream**: write a small temp file in the spec, run the loop with a fake `createMany`, check the batch sizes and the rows. Include: empty file, header only, a bad row in the middle, exactly one batch, one batch plus one.
3. **The thread**: one spec that the helper returns the answer, one that an error in the worker rejects, one that the timeout rejects.
4. **The API stays free**. Measure the longest time the main thread could not run anything while the work goes on:
   ```ts
   async function longestBlockMs(work: () => Promise<unknown>): Promise<number> {
     let longest = 0;
     let last = Date.now();
     const timer = setInterval(() => { longest = Math.max(longest, Date.now() - last - 10); last = Date.now(); }, 10);
     await work();
     await new Promise((r) => setTimeout(r, 30)); // let the timer fire once more
     clearInterval(timer);
     return longest;
   }

   expect(await longestBlockMs(() => runInWorker(file, bigInput))).toBeLessThan(100);
   ```
   The same function run inline shows the problem: several hundred milliseconds.
5. **End to end**: `POST` answers 202 fast; `GET` reaches `DONE`; `GET /v1/health/live` answers quickly while the import runs.
6. `npm run check && npm run test:e2e`.

Measured on this starter while writing this guide (3 million numbers checked for primes): inline blocked the main thread for about 460 ms; in a worker thread, about 2 ms.

## Before you build: ask

- How big can the input be (rows, megabytes)?
- May the request wait, or must it answer at once and report progress?
- What happens to a bad row: skip and report, or stop everything?
- Must the work survive a restart?
- Can the same input arrive twice, and what should happen then?
