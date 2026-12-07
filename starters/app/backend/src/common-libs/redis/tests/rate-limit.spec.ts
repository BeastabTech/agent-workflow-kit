import { KvService } from '..';
import { fakeConfig } from '../../constants/tests/fake-config';
import { countHit, tooManyRequests } from '../rate-limit';

describe('countHit', () => {
  let now = 1_000;
  const kv = () => new KvService(fakeConfig({ 'redis.url': '' }), () => now);

  it('allows up to points, then refuses, and says how long until the window ends', async () => {
    const store = kv();
    const limit = { points: 2, windowSec: 60 };
    expect(await countHit(store, 'k', limit)).toEqual({ allowed: true, remaining: 1, retryAfterSec: 60 });
    expect(await countHit(store, 'k', limit)).toMatchObject({ allowed: true, remaining: 0 });
    now += 30_000;
    expect(await countHit(store, 'k', limit)).toEqual({ allowed: false, remaining: 0, retryAfterSec: 30 });
  });
  it('a new window starts from zero', async () => {
    const store = kv();
    const limit = { points: 1, windowSec: 1 };
    await countHit(store, 'w', limit);
    now += 1_001;
    expect((await countHit(store, 'w', limit)).allowed).toBe(true);
  });
  it('tooManyRequests is a 429 that names the wait', () => {
    expect(tooManyRequests(7).getStatus()).toBe(429);
    expect(tooManyRequests(7).message).toMatch(/7 seconds/);
  });
});
