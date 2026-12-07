import { createHash } from 'crypto';
import type { RequestHandler } from 'express';
import { conflict, unprocessable } from '../api-response/http-error';
import type { AppConfig } from '../constants';
import type { KvService } from '../redis';

/** What is kept per key: who is working on it or what the answer was, and a hash of the request body. */
interface Stored {
  state: 'running' | 'done';
  bodyHash: string;
  statusCode?: number;
  body?: unknown;
}

/**
 * Put on a route that creates or changes something and must not happen twice when a client
 * repeats the request (double click, retry after a timeout, flaky network):
 *   router.post('/', auth(UserRole.ADMIN), idempotent(kv, config.idempotency), c.create);
 * The client sends `Idempotency-Key: <a fresh uuid per action>`. Without the header the route
 * behaves as usual. For one key, in order:
 *   1. first request: claim the key, run the handler, store its answer for 24 hours;
 *   2. repeat after it finished: send the stored answer, header `Idempotent-Replayed: true`;
 *   3. repeat while it is still running: 409, so two copies never run side by side;
 *   4. same key but a different body: 422, the client is reusing a key by mistake;
 *   5. the handler failed (any 4xx or 5xx): forget the key, so the client may try again.
 * The key is per user, method and route, so users can never see each other's answers.
 */
export function idempotent(kv: KvService, settings: AppConfig['idempotency']): RequestHandler {
  return async (req, res, next) => {
    const clientKey = req.get(settings.header);
    if (!clientKey) return next();

    const who = req.user?.userId ?? `ip:${req.ip ?? 'unknown'}`;
    const key = `idem:${who}:${req.method}:${req.baseUrl}${req.route?.path ?? req.path}:${clientKey}`;
    // Only a hash of the body is kept, never the body: it may contain a password.
    const bodyHash = createHash('sha256').update(JSON.stringify(req.body ?? null)).digest('hex');
    const running = JSON.stringify({ state: 'running', bodyHash } satisfies Stored);

    if (!(await kv.setNx(key, running, settings.lockTtlMs))) {
      const raw = await kv.get(key);
      if (!raw) return next(); // the claim expired between the two reads: treat as a first request
      const stored = JSON.parse(raw) as Stored;
      if (stored.bodyHash !== bodyHash) throw unprocessable('This Idempotency-Key was already used with a different request body');
      if (stored.state === 'running') throw conflict('A request with this Idempotency-Key is still running');
      res.setHeader('Idempotent-Replayed', 'true');
      res.status(stored.statusCode ?? 200).json(stored.body);
      return;
    }

    // Ours. Store the answer BEFORE it is sent: a client that repeats the request as soon as it
    // has the first answer must find "done", not "running".
    const send = res.json.bind(res);
    res.json = (body: unknown) => {
      const save =
        res.statusCode < 400
          ? kv.set(key, JSON.stringify({ state: 'done', bodyHash, statusCode: res.statusCode, body } satisfies Stored), settings.resultTtlMs)
          : kv.delIfEquals(key, running).then(() => undefined); // delIfEquals: remove the claim only if it is still ours
      save.catch(() => undefined).finally(() => send(body));
      return res;
    };
    next();
  };
}
