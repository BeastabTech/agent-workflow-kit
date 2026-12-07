/**
 * Every setting of the app, grouped. The only file that reads process.env.
 *
 * Called once at start (common-libs/bootstrap) and handed to createApp, so a service gets its
 * settings as a constructor argument: new NotesService(config.pagination). Nothing else reads
 * the environment. It is a function, not an object, so tests can set the environment first.
 */
const list = (value?: string) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
/** A whole number from the environment (0 allowed). Empty or not set: the default. */
const wholeNumber = (value: string | undefined, fallback: number) => (value === undefined || value === '' ? fallback : Number(value));

const constants = () => ({
  app: {
    env: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.APP_PORT || '3000', 10),
    // Proxies in front of the API (nginx, load balancer). 0 = none. Makes req.ip the caller's address.
    trustProxyHops: wholeNumber(process.env.TRUST_PROXY_HOPS, 0),
    bodyLimit: '100kb', // a bigger JSON body is refused with 413 before any handler runs
    shutdownGraceMs: 10_000, // on SIGTERM: stop taking requests, let running ones finish, then exit
  },
  cors: {
    whitelistUrls: list(process.env.CORS_WHITELIST),
  },
  log: {
    level: (process.env.LOG_LEVEL || 'info') as 'debug' | 'info' | 'warn' | 'error',
  },
  /** Every route, per address (common-libs/rate-limit). points 0 = off. */
  globalRateLimit: {
    points: wholeNumber(process.env.GLOBAL_RATE_LIMIT_PER_MIN, 300),
    windowSec: 60,
  },
  /** Per-route rules: rateLimit({ name: 'login', ...config.rateLimit.login }) on the route. Add a rule per need. */
  rateLimit: {
    default: { points: 60, windowSec: 60 },
  },
  pagination: {
    defaultLimit: 20,
    maxLimit: 100,
  },
});

export type AppConfig = ReturnType<typeof constants>;
export default constants;
