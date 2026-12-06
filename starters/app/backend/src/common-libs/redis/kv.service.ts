import { Inject, Injectable, Logger, OnModuleDestroy, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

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

/** Tests give their own clock under this name; the app uses the real one. */
export const CLOCK = 'CLOCK';

interface Entry {
  value: string;
  expiresAt: number | null; // null = never
}

/**
 * Small key-value store with expiry: the base for rate limits and idempotency keys.
 *
 * Uses Redis when REDIS_URL is set, so every copy of the API shares the same data. Without Redis,
 * or while Redis is down, the same methods work on an in-memory map: a limit that is slightly
 * wrong is better than an API that is down ("fail open"). In memory means per process, so with
 * several API copies you want Redis.
 */
@Injectable()
export class KvService implements OnModuleDestroy {
  private readonly logger = new Logger(KvService.name);
  private readonly client?: Redis;
  private readonly memory = new Map<string, Entry>();
  private lastWarningAt = 0;

  constructor(config: ConfigService, @Optional() @Inject(CLOCK) private readonly now: () => number = Date.now) {
    const url = config.get<string>('redis.url');
    if (!url) return;
    // Fail fast instead of queueing commands while Redis is away: the caller falls back to memory.
    this.client = new Redis(url, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false });
    this.client.on('error', (error) => this.warn(error));
    this.client.connect().catch((error) => this.warn(error));
  }

  get(key: string): Promise<string | null> {
    return this.run((redis) => redis.get(key), () => this.live(key)?.value ?? null);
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
        if (this.live(key)) return false;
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
        const current = this.live(key);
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

  /** Delete only if the key still holds this value. true = deleted. */
  delIfEquals(key: string, value: string): Promise<boolean> {
    return this.run(
      async (redis) => (await redis.eval(DEL_IF_EQUALS, 1, key, value)) === 1,
      () => this.live(key)?.value === value && this.memory.delete(key),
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
        const expiresAt = this.live(key)?.expiresAt;
        return expiresAt ? expiresAt - this.now() : null;
      },
    );
  }

  /** Which store answers right now. Shown by the health endpoint. */
  ping(): Promise<'redis' | 'memory'> {
    return this.run(async (redis) => ((await redis.ping()) === 'PONG' ? ('redis' as const) : ('memory' as const)), () => 'memory' as const);
  }

  onModuleDestroy(): void {
    this.client?.disconnect();
  }

  /** Every method goes through here: try Redis, and on any problem do the same thing in memory. */
  private async run<T>(onRedis: (redis: Redis) => Promise<T>, inMemory: () => T): Promise<T> {
    if (this.client?.status === 'ready') {
      try {
        return await onRedis(this.client);
      } catch (error) {
        this.warn(error);
      }
    }
    return inMemory();
  }

  /** The in-memory entry, unless it has expired (expired entries are removed when they are looked at). */
  private live(key: string): Entry | undefined {
    const entry = this.memory.get(key);
    if (entry?.expiresAt && entry.expiresAt <= this.now()) {
      this.memory.delete(key);
      return undefined;
    }
    return entry;
  }

  /** At most one warning a minute: a Redis outage must not flood the log. */
  private warn(error: unknown): void {
    if (this.now() - this.lastWarningAt < 60_000) return;
    this.lastWarningAt = this.now();
    this.logger.warn(`Redis unavailable, using memory: ${error instanceof Error ? error.message : error}`);
  }
}
