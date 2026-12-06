import { CallHandler, ConflictException, ExecutionContext, Injectable, NestInterceptor, UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, mergeMap, switchMap } from 'rxjs/operators';
import { KvService } from '../redis';

/** What is kept per key: who is working on it or what the answer was, and a hash of the request body. */
interface Stored {
  state: 'running' | 'done';
  bodyHash: string;
  data?: unknown;
}

/**
 * Makes a route safe to repeat (see @Idempotent). For one key, in order:
 *   1. first request: claim the key, run the handler, store its answer for 24 hours;
 *   2. repeat after it finished: return the stored answer, header `Idempotent-Replayed: true`;
 *   3. repeat while it is still running: 409, so two copies never run side by side;
 *   4. same key but a different body: 422, the client is reusing a key by mistake;
 *   5. the handler failed: forget the key, so the client may try again.
 * The key is per user, method and route, so users can never see each other's answers.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly kv: KvService, private readonly config: ConfigService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<{ headers: Record<string, string | undefined>; method: string; route?: { path?: string }; url: string; user?: { userId?: string }; ip?: string; body?: unknown }>();
    const settings = this.config.get<{ header: string; resultTtlMs: number; lockTtlMs: number }>('idempotency')!;
    const clientKey = req.headers[settings.header.toLowerCase()];
    if (!clientKey) return next.handle();

    const who = req.user?.userId ?? `ip:${req.ip ?? 'unknown'}`;
    const key = `idem:${who}:${req.method}:${req.route?.path ?? req.url}:${clientKey}`;
    // Only a hash of the body is kept, never the body: it may contain a password.
    const bodyHash = createHash('sha256').update(JSON.stringify(req.body ?? null)).digest('hex');
    const running = JSON.stringify({ state: 'running', bodyHash } satisfies Stored);

    return from(this.kv.setNx(key, running, settings.lockTtlMs)).pipe(
      switchMap((claimed) => {
        if (!claimed) return from(this.kv.get(key)).pipe(mergeMap((raw) => this.repeat(raw, bodyHash, http.getResponse(), next)));
        return next.handle().pipe(
          mergeMap(async (data) => {
            await this.kv.set(key, JSON.stringify({ state: 'done', bodyHash, data } satisfies Stored), settings.resultTtlMs);
            return data;
          }),
          // delIfEquals: remove the claim only if it is still ours.
          catchError((error) => from(this.kv.delIfEquals(key, running)).pipe(mergeMap(() => throwError(() => error)))),
        );
      }),
    );
  }

  private repeat(raw: string | null, bodyHash: string, res: { setHeader(name: string, value: string): void }, next: CallHandler): Observable<unknown> {
    if (!raw) return next.handle(); // the claim expired between the two reads: treat as a first request
    const stored = JSON.parse(raw) as Stored;
    if (stored.bodyHash !== bodyHash) return throwError(() => new UnprocessableEntityException('This Idempotency-Key was already used with a different request body'));
    if (stored.state === 'running') return throwError(() => new ConflictException('A request with this Idempotency-Key is still running'));
    res.setHeader('Idempotent-Replayed', 'true');
    return of(stored.data);
  }
}
