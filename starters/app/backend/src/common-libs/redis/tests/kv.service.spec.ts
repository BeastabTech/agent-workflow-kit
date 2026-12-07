import { Logger } from '@nestjs/common';
import Redis from 'ioredis';
import { KvService } from '..';
import { fakeConfig } from '../../constants/tests/fake-config';

// A stand-in for the Redis client, so an outage and a recovery can be played without a server.
// up() / down() do what ioredis does: change `status` and emit the event.
jest.mock('ioredis', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { EventEmitter } = require('events');
  class FakeRedis extends EventEmitter {
    static last: FakeRedis;
    status = 'connecting';
    data = new Map<string, string>();
    ttls = new Map<string, number>();
    failCommands = false;
    constructor() {
      super();
      FakeRedis.last = this;
    }
    private do<T>(fn: () => T): Promise<T> {
      return this.failCommands ? Promise.reject(new Error('READONLY')) : Promise.resolve(fn());
    }
    connect = () => Promise.resolve();
    disconnect = () => undefined;
    get = (key: string) => this.do(() => this.data.get(key) ?? null);
    set = (key: string, value: string, px?: string, ttlMs?: number) =>
      this.do(() => {
        this.data.set(key, value);
        if (px === 'PX' && ttlMs) this.ttls.set(key, ttlMs);
        return 'OK';
      });
    del = (...keys: string[]) => this.do(() => keys.filter((key) => this.data.delete(key)).length);
    ping = () => this.do(() => 'PONG');
    up() {
      this.status = 'ready';
      this.emit('ready');
    }
    down() {
      this.status = 'reconnecting';
      this.emit('error', new Error('ECONNREFUSED'));
    }
  }
  return { __esModule: true, default: FakeRedis };
});

interface FakeRedis {
  data: Map<string, string>;
  ttls: Map<string, number>;
  failCommands: boolean;
  up(): void;
  down(): void;
}

// No Redis URL here, so these run against the in-memory fallback: the same code path the app
// uses when Redis is off or down. The same behaviour on real Redis is tested in tests/e2e/kv-redis.e2e-spec.ts.
describe('KvService (in-memory)', () => {
  let now = 1_000;
  const kv = new KvService(fakeConfig({ 'redis.url': '' }), () => now);

  it('get / set / del', async () => {
    expect(await kv.get('a')).toBeNull();
    await kv.set('a', '1');
    expect(await kv.get('a')).toBe('1');
    await kv.del('a');
    expect(await kv.get('a')).toBeNull();
  });
  it('a value with a ttl disappears when the time is over; ttlMs tells what is left', async () => {
    await kv.set('t', 'x', 1000);
    now += 400;
    expect(await kv.ttlMs('t')).toBe(600);
    now += 600;
    expect(await kv.get('t')).toBeNull();
    expect(await kv.ttlMs('t')).toBeNull();
  });
  it('ttlMs is null for a key that never expires', async () => {
    await kv.set('forever', 'x');
    expect(await kv.ttlMs('forever')).toBeNull();
  });
  it('setNx: only the first caller gets the key, until it expires', async () => {
    expect(await kv.setNx('lock', 'me', 1000)).toBe(true);
    expect(await kv.setNx('lock', 'you', 1000)).toBe(false);
    expect(await kv.get('lock')).toBe('me');
    now += 1001;
    expect(await kv.setNx('lock', 'you', 1000)).toBe(true);
  });
  it('delIfEquals: deletes only when the value is still the caller\'s', async () => {
    await kv.set('owned', 'mine');
    expect(await kv.delIfEquals('owned', 'not-mine')).toBe(false);
    expect(await kv.get('owned')).toBe('mine');
    expect(await kv.delIfEquals('owned', 'mine')).toBe(true);
    expect(await kv.get('owned')).toBeNull();
  });
  it('incrWithTtl: counts inside one window, then starts again', async () => {
    expect(await kv.incrWithTtl('c', 1000)).toEqual({ count: 1, ttlMs: 1000 });
    now += 400;
    expect(await kv.incrWithTtl('c', 1000)).toEqual({ count: 2, ttlMs: 600 });
    now += 601;
    expect(await kv.incrWithTtl('c', 1000)).toEqual({ count: 1, ttlMs: 1000 });
  });
  it('delMany: deletes the keys given, counts those that existed, leaves the rest', async () => {
    await kv.set('m1', 'x');
    await kv.set('m2', 'x');
    await kv.set('keep', 'x');
    expect(await kv.delMany(['m1', 'm2', 'never-set'])).toBe(2);
    expect(await kv.get('m1')).toBeNull();
    expect(await kv.get('keep')).toBe('x');
    expect(await kv.delMany([])).toBe(0);
  });
  it('expired keys that nobody reads again are removed, so memory does not grow for ever', async () => {
    const own = new KvService(fakeConfig({ 'redis.url': '' }), () => now);
    const size = () => (own as unknown as { memory: Map<string, unknown> }).memory.size;
    for (let i = 0; i < 999; i++) await own.set(`short-${i}`, 'x', 10);
    expect(size()).toBe(999);
    now += 11;
    await own.set('the-1000th-write', 'x'); // every 1000 writes the expired ones are dropped
    expect(size()).toBe(1);
  });
  it('reports which store is in use', async () => {
    expect(await kv.ping()).toBe('memory');
  });
});

describe('KvService (Redis configured)', () => {
  let now = 1_000;
  let kv: KvService;
  let redis: FakeRedis;
  let warn: jest.SpyInstance;
  let log: jest.SpyInstance;

  /** Let the copy to Redis, which starts on "ready", finish. */
  const settled = () => new Promise((resolve) => setImmediate(resolve));

  beforeEach(() => {
    now = 1_000;
    warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    kv = new KvService(fakeConfig({ 'redis.url': 'redis://test' }), () => now);
    redis = (Redis as unknown as { last: FakeRedis }).last;
  });
  afterEach(() => jest.restoreAllMocks());

  it('Redis available: values go to Redis, nothing is kept in memory, nothing is logged', async () => {
    redis.up();
    await kv.set('a', '1');
    expect(redis.data.get('a')).toBe('1');
    expect(await kv.get('a')).toBe('1');
    expect(await kv.delMany(['a', 'b'])).toBe(1);
    expect(await kv.ping()).toBe('redis');
    expect(warn).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
  it('Redis unavailable: the same calls keep working from memory, expiry included', async () => {
    redis.down();
    await kv.set('a', '1', 1000);
    expect(await kv.get('a')).toBe('1');
    expect(redis.data.has('a')).toBe(false);
    expect(await kv.ping()).toBe('memory');
    now += 1001;
    expect(await kv.get('a')).toBeNull();
  });
  it('a command that fails while connected also falls back, for that call', async () => {
    redis.up();
    redis.failCommands = true;
    await kv.set('a', '1');
    expect(await kv.get('a')).toBe('1');
    expect(warn).toHaveBeenCalledTimes(1);
  });
  it('the fallback is logged once, not on every call', async () => {
    redis.down();
    redis.down();
    await kv.get('a');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/Redis unavailable, using memory/);
    now += 60_001;
    redis.down(); // still down a minute later: say it again
    expect(warn).toHaveBeenCalledTimes(2);
  });
  it('reconnect: Redis is used again and the recovery is logged once', async () => {
    redis.up();
    await kv.set('before', 'in-redis');
    redis.down();
    await kv.set('during', 'in-memory');
    redis.up();
    await settled();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0][0]).toMatch(/Redis is back/);
    expect(await kv.get('before')).toBe('in-redis');
    await kv.set('after', '1');
    expect(redis.data.get('after')).toBe('1');
    redis.up(); // a second "ready" with no outage in between says nothing
    await settled();
    expect(log).toHaveBeenCalledTimes(1);
  });
  it('reconnect: what was written during the outage reaches Redis, with the time it has left', async () => {
    redis.down();
    await kv.set('auth:session:s1', '0', 60_000); // a "revoked" mark written while Redis was away
    await kv.set('forever', 'x');
    now += 20_000;
    redis.up();
    await settled();
    expect(redis.data.get('auth:session:s1')).toBe('0');
    expect(redis.ttls.get('auth:session:s1')).toBe(40_000);
    expect(redis.data.get('forever')).toBe('x');
    expect((kv as unknown as { memory: Map<string, unknown> }).memory.size).toBe(0); // one store at a time
  });
  it('reconnect: an old value still in Redis never wins over a newer one from the outage', async () => {
    redis.up();
    await kv.set('auth:session:s1', '1', 60_000); // cached "valid"
    redis.down();
    await kv.set('auth:session:s1', '0', 60_000); // revoked during the outage
    redis.up();
    expect(await kv.get('auth:session:s1')).toBe('0'); // even a read that arrives before the copy has finished
  });
  it('reconnect: a key deleted during the outage is deleted in Redis too', async () => {
    redis.up();
    await kv.set('gone', '1');
    await kv.set('gone-too', '1');
    await kv.set('back', '1');
    redis.down();
    await kv.del('gone');
    await kv.delMany(['gone-too', 'back']);
    await kv.set('back', '2'); // deleted, then written again: the write is the last word
    redis.up();
    await settled();
    expect([...redis.data.keys()].sort()).toEqual(['back']);
    expect(redis.data.get('back')).toBe('2');
  });
  it('reconnect: a value that expired during the outage is not copied', async () => {
    redis.down();
    await kv.set('short', 'x', 1000);
    now += 1001;
    redis.up();
    await settled();
    expect(redis.data.has('short')).toBe(false);
  });
  it('Redis fails again while the copy runs: memory stays in charge and nothing is lost', async () => {
    redis.down();
    await kv.set('a', '1');
    redis.failCommands = true;
    redis.up();
    await settled();
    expect(await kv.get('a')).toBe('1');
    redis.failCommands = false;
    redis.up();
    await settled();
    expect(redis.data.get('a')).toBe('1');
  });
  it('a call made while the first connection is still being set up is served from memory, quietly, and kept', async () => {
    await kv.set('early', '1'); // the client is "connecting": not an error, so no warning
    redis.up();
    await settled();
    expect(warn).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(redis.data.get('early')).toBe('1');
  });
  it('a new outage after a recovery is reported at once', async () => {
    redis.down();
    redis.up();
    await settled();
    redis.down();
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
