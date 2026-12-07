import type { Request, RequestHandler } from 'express';
import { tooManyRequests } from '../api-response/http-error';
import { FixedWindowCounter } from './fixed-window';

export interface RateLimitRule {
  /** Keeps the counts of two rules apart, and shows in logs. */
  name: string;
  /** Hits allowed per window. 0 turns the rule off. */
  points: number;
  windowSec: number;
  /** Who is counted. Default: the caller's address. For a login, count the email too. */
  key?: (req: Request) => string;
}

/**
 * 429 with Retry-After once a caller passes the rule; RateLimit-Remaining on every answer.
 *   app.use(rateLimit({ name: 'global', ...config.globalRateLimit }));          every route, first
 *   router.post('/login', rateLimit({ name: 'login', points: 5, windowSec: 60,
 *     key: (req) => `${req.ip}:${String(req.body?.email).toLowerCase()}` }), handler);
 * req.ip is the caller only when TRUST_PROXY_HOPS matches the proxies in front (app.ts).
 */
export function rateLimit(rule: RateLimitRule, counter = new FixedWindowCounter()): RequestHandler {
  if (rule.points <= 0) return (_req, _res, next) => next();
  const keyOf = rule.key ?? ((req: Request) => req.ip ?? 'unknown');
  return (req, res, next) => {
    const result = counter.hit(`${rule.name}:${keyOf(req)}`, rule.points, rule.windowSec);
    res.setHeader('RateLimit-Remaining', String(result.remaining));
    next(result.allowed ? undefined : tooManyRequests(result.retryAfterSec));
  };
}
