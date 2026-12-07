// The app tests run with the in-memory store. This file checks the same KvService on real Redis,
// including both Lua scripts. It is skipped when no Redis is configured.
import { randomUUID } from 'crypto';
import { KvService } from 'common-libs/redis';
import { fakeConfig } from 'common-libs/constants/tests/fake-config';

const url = process.env.REAL_REDIS_URL;
const maybe = url ? describe : describe.skip;

maybe('KvService on Redis', () => {
  const kv = new KvService(fakeConfig({ 'redis.url': url }));
  const key = () => `test:${randomUUID()}`;
  afterAll(() => kv.onModuleDestroy());

  it('connects', async () => {
    for (let i = 0; i < 40 && (await kv.ping()) !== 'redis'; i++) await new Promise((r) => setTimeout(r, 50));
    expect(await kv.ping()).toBe('redis');
  });
  it('get / set with ttl / ttlMs / del', async () => {
    const k = key();
    expect(await kv.get(k)).toBeNull();
    await kv.set(k, 'v', 5000);
    expect(await kv.get(k)).toBe('v');
    expect(await kv.ttlMs(k)).toBeGreaterThan(0);
    await kv.del(k);
    expect(await kv.get(k)).toBeNull();
    expect(await kv.ttlMs(k)).toBeNull();
  });
  it('delMany deletes several keys in one call and counts those that existed', async () => {
    const [a, b, missing] = [key(), key(), key()];
    await kv.set(a, '1', 5000);
    await kv.set(b, '1', 5000);
    expect(await kv.delMany([a, b, missing])).toBe(2);
    expect(await kv.get(a)).toBeNull();
    expect(await kv.get(b)).toBeNull();
  });
  it('setNx gives the key to exactly one of many callers at once', async () => {
    const k = key();
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => kv.setNx(k, `caller-${i}`, 5000)));
    expect(results.filter(Boolean)).toHaveLength(1);
    await kv.del(k);
  });
  it('delIfEquals deletes only the owner\'s value', async () => {
    const k = key();
    await kv.set(k, 'mine', 5000);
    expect(await kv.delIfEquals(k, 'other')).toBe(false);
    expect(await kv.delIfEquals(k, 'mine')).toBe(true);
    expect(await kv.get(k)).toBeNull();
  });
  it('incrWithTtl counts in one window and sets the expiry only on the first hit', async () => {
    const k = key();
    const first = await kv.incrWithTtl(k, 5000);
    const second = await kv.incrWithTtl(k, 5000);
    expect([first.count, second.count]).toEqual([1, 2]);
    expect(second.ttlMs).toBeGreaterThan(0);
    expect(second.ttlMs).toBeLessThanOrEqual(first.ttlMs);
    await kv.del(k);
  });
});
