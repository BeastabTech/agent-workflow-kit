import { KvService } from '../redis';
import { fakeConfig } from './fake-config';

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
  it('reports which store is in use', async () => {
    expect(await kv.ping()).toBe('memory');
  });
});
