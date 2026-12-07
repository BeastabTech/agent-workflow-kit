/**
 * Every setting of the app, grouped. The only file that reads process.env.
 *
 * Called once at start (common-libs/bootstrap) and handed to createApp, so a service gets its
 * settings as a constructor argument: new SessionService(prisma, kv, config.session). The few
 * helpers that run outside a request (password hashing, page sizes) call constants() themselves.
 * It is a function, not an object, so tests can set the environment first.
 */
const list = (value?: string) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
/** A whole number from the environment (0 allowed). Empty or not set: the default. */
export const wholeNumber = (value: string | undefined, fallback: number) => (value === undefined || value === '' ? fallback : Number(value));
/** A time given in seconds in the environment, as milliseconds. Empty or not set: the default. */
export const secondsToMs = (value: string | undefined, defaultSec: number) => (Number(value) > 0 ? Number(value) : defaultSec) * 1000;

const constants = () => ({
  app: {
    env: process.env.NODE_ENV || 'development',
    port: parseInt(process.env.APP_PORT || '3000', 10),
    // Proxies in front of the API (nginx, load balancer). With 1, req.ip is the address the proxy
    // received the request from; with 0 (no proxy) it is the connection's address. A number, never
    // "trust all": then any client could pick its own address with an X-Forwarded-For header.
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
  jwt: {
    accessTokenSecret: process.env.JWT_ACCESS_TOKEN_SECRET || '',
    accessTokenExpiry: process.env.JWT_ACCESS_TOKEN_EXPIRY || '15m', // short: a stolen one is useless soon
    refreshTokenSecret: process.env.JWT_REFRESH_TOKEN_SECRET || '',
    refreshTokenExpiry: process.env.JWT_REFRESH_TOKEN_EXPIRY || '7d', // long: how long a user stays signed in
  },
  login: {
    // LOCAL DEVELOPMENT ONLY. When set, this password signs in to ANY account, so you can test as
    // any user without knowing their password. It is ignored when NODE_ENV is "production", and
    // the app refuses to start in production if it is set at all (validation/environment.validator.ts).
    devMasterPassword: process.env.DEV_MASTER_PASSWORD || '',
    // The first admin, created by a migration so a new database can be signed in to at once.
    // CHANGE ITS PASSWORD before real use: the app warns at every start while it is still the default.
    seedAdminEmail: 'admin@example.com',
    seedAdminPassword: 'Password123!',
  },
  session: {
    maxPerUser: 10, // signing in on an 11th device signs out the one unused for longest
    // How long "this session is open, this user has this role" is answered from the cache.
    // Longer = fewer database reads. Shorter = a change made by another API copy without Redis is seen sooner.
    cacheTtlMs: secondsToMs(process.env.SESSION_CACHE_TTL_SEC, 60),
  },
  redis: {
    url: process.env.REDIS_URL || '', // empty = no Redis, counters and caches are kept in memory
  },
  /** Every route, per address, checked before anything else (app.ts). points 0 = off, for load tests. */
  globalRateLimit: {
    points: wholeNumber(process.env.GLOBAL_RATE_LIMIT_PER_MIN, 300), // a page makes 3 to 5 calls: 300 a minute is far above a person
    windowSec: 60,
  },
  /** Requests allowed per window, per signed-in user (or per address when nobody is signed in). Used as limit('login') in a routes file. */
  rateLimit: {
    login: { points: 10, windowSec: 60 },
    register: { points: 5, windowSec: 60 },
    refreshToken: { points: 30, windowSec: 60 },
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
  password: {
    minLength: 8,
    maxLength: 72, // bcrypt reads only the first 72 bytes
    hashRounds: 10,
  },
});

export type AppConfig = ReturnType<typeof constants>;
export type RateLimitRule = keyof AppConfig['rateLimit'];
export default constants;
