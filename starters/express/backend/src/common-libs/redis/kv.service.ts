import Redis from 'ioredis';
import type { Logger } from '../logger';
import { MemoryStore } from './memory-store';

// Two steps that must happen as one. A Lua script runs atomically inside Redis, so no other
// request can get in between.
// 1. Count, and start the window only on the first hit (otherwise the key might never expire).
const INCR_WITH_TTL = `
local count = redis.call('INCR', KEYS[1])
if count == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { count, redis.call('PTTL', KEYS[1]) }`;
// 2. Delete only if the value is still mine (otherwise I could delete what someone else wrote after my key expired).
const DEL_IF_EQUALS = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

const quiet: Pick<Logger, 'info' | 'warn'> = { info: () => undefined, warn: () => undefined };

/**
 * Small key-value store with expiry: the base for rate limits, the session cache and idempotency keys.
 *
 * Uses Redis when a URL is given, so every copy of the API shares the same data. Without Redis,
 * or while Redis is down, the same methods work on an in-memory map: a limit that is slightly
 * wrong is better than an API that is down ("fail open"). In memory means per process, so with
 * several API copies you want Redis.
 *
 * One store answers at a time. When Redis comes back, what was written and deleted in memory
 * during the outage is copied to Redis first (it is newer than what Redis still holds: think of a
 * "revoked" mark written while Redis was away), then memory is emptied. Use this for data that may
 * be lost (counters, caches, short locks), and keep the truth in the database.
 *
 *   const kv = new KvService(config.redis.url, { log: createLogger('Kv') });   once, in bootstrap
 *   await kv.close();                                                          on shutdown
 */
export class KvService {
  private readonly client?: Redis;
  private readonly memory: MemoryStore;
  private readonly now: () => number;
  private readonly log: Pick<Logger, 'info' | 'warn'>;
  private lastWarningAt = 0;
  private usingMemory = false; // true from the first call Redis could not serve until memory has been copied back
  private recovering?: Promise<void>;

  /** `now` is for tests that move the clock; `log` receives "Redis unavailable" and "Redis is back". */
  constructor(url: string, opts: { now?: () => number; log?: Pick<Logger, 'info' | 'warn'> } = {}) {
    this.now = opts.now ?? Date.now;
    this.log = opts.log ?? quiet;
    this.memory = new MemoryStore(this.now, Boolean(url));
    if (!url) return;
    // Fail fast instead of queueing commands while Redis is away: the caller falls back to memory.
    this.client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
    this.client.on('error', (error) => this.warn(error));
    this.client.on('ready', () => void this.recover()); // ioredis reconnects by itself; this fires each time it succeeds
    this.client.connect().catch((error) => this.warn(error));
  }

  get(key: string): Promise<string | null> {
    return this.run((redis) => redis.get(key), () => this.memory.live(key)?.value ?? null);
  }

  /** Store a value. With ttlMs it disappears by itself after that time. */
  async set(key: string, value: string, ttlMs?: number): Promise<void> {
    await this.run<unknown>(
      (redis) => (ttlMs ? redis.set(key, value, 'PX', ttlMs) : redis.set(key, value)),
      () => this.memory.set(key, { value, expiresAt: ttlMs ? this.now() + ttlMs : null }),
    );
  }

  /** Store only if the key is free. true = this caller got it. The way to claim something exactly once. */
  setNx(key: string, value: string, ttlMs: number): Promise<boolean> {
    return this.run(
      async (redis) => (await redis.set(key, value, 'PX', ttlMs, 'NX')) === 'OK',
      () => {
        if (this.memory.live(key)) return false;
        this.memory.set(key, { value, expiresAt: this.now() + ttlMs });
        return true;
      },
    );
  }

  /** Add one to a counter. The first hit starts a window of ttlMs; returns the count and the time left in the window. */
  incrWithTtl(key: string, ttlMs: number): Promise<{ count: number; ttlMs: number }> {
    return this.run(
      async (redis) => {
        const [count, left] = (await redis.eval(INCR_WITH_TTL, 1, key, ttlMs)) as [number, number];
        return { count, ttlMs: left };
      },
      () => {
        const current = this.memory.live(key);
        const count = current ? Number(current.value) + 1 : 1;
        const expiresAt = current?.expiresAt ?? this.now() + ttlMs;
        this.memory.set(key, { value: String(count), expiresAt });
        return { count, ttlMs: expiresAt - this.now() };
      },
    );
  }

  async del(key: string): Promise<void> {
    await this.run<unknown>((redis) => redis.del(key), () => this.memory.delete(key));
  }

  /** Delete several keys in one round trip. Returns how many existed. */
  delMany(keys: string[]): Promise<number> {
    if (!keys.length) return Promise.resolve(0);
    return this.run(
      (redis) => redis.del(...keys),
      () => keys.filter((key) => this.memory.delete(key)).length,
    );
  }

  /** Delete only if the key still holds this value. true = deleted. */
  delIfEquals(key: string, value: string): Promise<boolean> {
    return this.run(
      async (redis) => (await redis.eval(DEL_IF_EQUALS, 1, key, value)) === 1,
      () => this.memory.live(key)?.value === value && this.memory.delete(key),
    );
  }

  /** Time left before the key expires. null = no such key, or it never expires. */
  ttlMs(key: string): Promise<number | null> {
    return this.run(
      async (redis) => {
        const left = await redis.pttl(key);
        return left >= 0 ? left : null;
      },
      () => {
        const expiresAt = this.memory.live(key)?.expiresAt;
        return expiresAt ? expiresAt - this.now() : null;
      },
    );
  }

  /** Which store answers right now. Shown by the health endpoint. */
  ping(): Promise<'redis' | 'memory'> {
    return this.run(async (redis) => ((await redis.ping()) === 'PONG' ? ('redis' as const) : ('memory' as const)), () => 'memory' as const);
  }

  close(): void {
    this.client?.disconnect();
  }

  /** Every method goes through here: try Redis, and on any problem do the same thing in memory. */
  private async run<T>(onRedis: (redis: Redis) => Promise<T>, inMemory: () => T): Promise<T> {
    if (this.client?.status === 'ready') {
      if (this.usingMemory) await this.recover(); // never read Redis while memory still holds newer values
      if (!this.usingMemory) {
        try {
          return await onRedis(this.client);
        } catch (error) {
          this.warn(error);
        }
      }
    }
    if (this.client) this.usingMemory = true; // Redis is configured but did not answer
    return inMemory();
  }

  /** Redis answers again: bring it up to date, then switch back to it. Callers that arrive meanwhile wait for the same run. */
  private recover(): Promise<void> {
    this.recovering ??= this.copyMemoryToRedis().finally(() => (this.recovering = undefined));
    return this.recovering;
  }

  private async copyMemoryToRedis(): Promise<void> {
    if (!this.usingMemory || !this.client) return;
    try {
      const { deleted, live } = this.memory.changes();
      if (deleted.length) await this.client.del(...deleted);
      for (const [key, entry] of live) {
        if (entry.expiresAt) await this.client.set(key, entry.value, 'PX', entry.expiresAt - this.now());
        else await this.client.set(key, entry.value);
      }
    } catch (error) {
      this.warn(error); // gone again before the copy finished: stay on memory, try at the next "ready"
      return;
    }
    this.memory.clear();
    this.usingMemory = false;
    if (!this.lastWarningAt) return; // only calls made before the first connection finished: not an outage, nothing to report
    this.lastWarningAt = 0; // the next outage is reported at once
    this.log.info('Redis is back, memory fallback copied to it and cleared');
  }

  /** At most one warning a minute: a Redis outage must not flood the log. */
  private warn(error: unknown): void {
    this.usingMemory = true;
    if (this.lastWarningAt && this.now() - this.lastWarningAt < 60_000) return;
    this.lastWarningAt = this.now();
    this.log.warn(`Redis unavailable, using memory: ${error instanceof Error ? error.message : error}`);
  }
}
