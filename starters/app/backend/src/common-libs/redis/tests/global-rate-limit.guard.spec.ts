import { ExecutionContext } from '@nestjs/common';
import { GlobalRateLimitGuard, KvService } from '..';
import { fakeConfig } from '../../constants/tests/fake-config';

function setup(points: number) {
  const headers: Record<string, string> = {};
  const req = { ip: '1.2.3.4' };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ setHeader: (k: string, v: string) => (headers[k] = v) }) }),
  } as unknown as ExecutionContext;
  const config = fakeConfig({ 'redis.url': '', globalRateLimit: { points, windowSec: 60 } });
  return { guard: new GlobalRateLimitGuard(config, new KvService(config)), ctx, headers, req };
}

describe('GlobalRateLimitGuard', () => {
  it('counts per address on every route, then 429 with Retry-After', async () => {
    const { guard, ctx, headers } = setup(2);
    expect(await guard.canActivate(ctx)).toBe(true);
    expect(await guard.canActivate(ctx)).toBe(true);
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 429 });
    expect(Number(headers['Retry-After'])).toBeGreaterThan(0);
  });
  it('another address has its own counter', async () => {
    const { guard, ctx, req } = setup(1);
    await guard.canActivate(ctx);
    req.ip = '5.6.7.8';
    expect(await guard.canActivate(ctx)).toBe(true);
  });
  it('points 0 means off: nothing is counted', async () => {
    const { guard, ctx } = setup(0);
    for (let i = 0; i < 50; i++) expect(await guard.canActivate(ctx)).toBe(true);
  });
  it('the default is 300 a minute', () => {
    expect(fakeConfig().get('globalRateLimit')).toEqual({ points: 300, windowSec: 60 });
  });
});
