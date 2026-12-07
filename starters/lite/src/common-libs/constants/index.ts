/**
 * Every setting of the app, grouped. The only file that reads process.env.
 *
 * Loaded into ConfigModule (app.module.ts), so services read it as
 *   config.get<number>('pagination.maxLimit')
 * Code that runs before the app exists (decorators on DTOs) calls constants() directly.
 * It is a function, not an object, so tests can set the environment first.
 */
const list = (value?: string) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
/** A whole number from the environment (0 allowed). Empty or not set: the default. */
const wholeNumber = (value: string | undefined, fallback: number) => (value === undefined || value === '' ? fallback : Number(value));

export default () => ({
  app: {
    env: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.APP_PORT || '3000', 10),
    // Proxies in front of the API (nginx, load balancer). 0 = none. Makes req.ip the caller's address.
    trustProxyHops: wholeNumber(process.env.TRUST_PROXY_HOPS, 0),
  },
  cors: {
    whitelistUrls: list(process.env.CORS_WHITELIST),
  },
  redis: {
    url: process.env.REDIS_URL || '', // empty = no Redis, counters and keys are kept in memory
  },
  /** Every route, per address, once `starter add kv` is in and GlobalRateLimitGuard is registered. points 0 = off. */
  globalRateLimit: {
    points: wholeNumber(process.env.GLOBAL_RATE_LIMIT_PER_MIN, 300),
    windowSec: 60,
  },
  /** Requests allowed per window, per caller. Used as @RateLimit('default') once `starter add kv` is in. Add a rule per need. */
  rateLimit: {
    default: { points: 60, windowSec: 60 },
  },
  idempotency: {
    header: 'Idempotency-Key',
    resultTtlMs: 24 * 60 * 60 * 1000, // how long a finished request can be replayed
    lockTtlMs: 60 * 1000, // how long a request may run before its key is free again
  },
  pagination: {
    defaultLimit: 20,
    maxLimit: 100,
  },
  swagger: {
    title: 'API',
    path: 'docs',
  },
});
