import type { RequestHandler } from 'express';
import { tooManyRequests } from '../api-response/http-error';
import type { KvService } from './kv.service';

/** A limit: this many requests per window. */
export interface Limit {
  points: number;
  windowSec: number;
}

export interface Hit {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/** Count one request on `key` (fixed window). Shared by both middlewares below, so they count the same way. */
export async function countHit(kv: KvService, key: string, limit: Limit): Promise<Hit> {
  const { count, ttlMs } = await kv.incrWithTtl(key, limit.windowSec * 1000);
  return { allowed: count <= limit.points, remaining: Math.max(0, limit.points - count), retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)) };
}

/**
 * The first middleware in app.ts: a limit per address on every route, before the token is even
 * read. A cheap first line against one client flooding the API; per-route limits still apply after
 * it. Cost: one KvService counter per request (Redis, or memory). No database.
 * Off when points is 0 (GLOBAL_RATE_LIMIT_PER_MIN=0), for load tests.
 * Behind a proxy set TRUST_PROXY_HOPS, or every caller has the proxy's address and shares one counter.
 */
export function globalRateLimit(kv: KvService, limit: Limit): RequestHandler {
  if (!limit.points) return (_req, _res, next) => next();
  return async (req, _res, next) => {
    const hit = await countHit(kv, `rl:global:${req.ip ?? 'unknown'}`, limit);
    next(hit.allowed ? undefined : tooManyRequests(hit.retryAfterSec));
  };
}

/**
 * A fixed-window limit for one route, put after auth() in the routes file:
 *   router.post('/login', rateLimit(kv, 'login', config.rateLimit.login), c.login);
 * One counter per signed-in user, or per address when nobody is signed in (login, register).
 * Sends X-RateLimit-Limit / -Remaining / -Reset, and 429 with Retry-After past the limit.
 */
export function rateLimit(kv: KvService, rule: string, limit: Limit): RequestHandler {
  return async (req, res, next) => {
    const who = req.user?.userId ? `user:${req.user.userId}` : `ip:${req.ip ?? 'unknown'}`;
    const hit = await countHit(kv, `rl:${rule}:${who}`, limit);
    res.setHeader('X-RateLimit-Limit', String(limit.points));
    res.setHeader('X-RateLimit-Remaining', String(hit.remaining));
    res.setHeader('X-RateLimit-Reset', String(hit.retryAfterSec));
    next(hit.allowed ? undefined : tooManyRequests(hit.retryAfterSec));
  };
}
