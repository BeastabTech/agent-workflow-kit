import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { KvService, RATE_LIMIT_KEY, RateLimiterGuard } from '..';
import { fakeConfig } from '../../constants/tests/fake-config';

function setup(rule?: string) {
  const handler = () => undefined;
  if (rule) Reflect.defineMetadata(RATE_LIMIT_KEY, rule, handler);
  const headers: Record<string, string> = {};
  const req: { user?: { userId: string }; ip: string } = { ip: '1.2.3.4' };
  const ctx = {
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ setHeader: (k: string, v: string) => (headers[k] = String(v)) }) }),
  } as unknown as ExecutionContext;
  const config = fakeConfig({ 'redis.url': '', 'rateLimit.login': { points: 2, windowSec: 60 } });
  const guard = new RateLimiterGuard(new Reflector(), config, new KvService(config));
  return { guard, ctx, headers, req };
}

describe('RateLimiterGuard', () => {
  it('lets a route without @RateLimit through untouched', async () => {
    const { guard, ctx, headers } = setup();
    expect(await guard.canActivate(ctx)).toBe(true);
    expect(headers).toEqual({});
  });
  it('allows up to the limit, then answers 429 with Retry-After', async () => {
    const { guard, ctx, headers } = setup('login');
    await guard.canActivate(ctx);
    await guard.canActivate(ctx);
    expect(headers['X-RateLimit-Limit']).toBe('2');
    expect(headers['X-RateLimit-Remaining']).toBe('0');
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 429 });
    expect(Number(headers['Retry-After'])).toBeGreaterThan(0);
  });
  it('counts a signed-in user separately from an address', async () => {
    const { guard, ctx, req } = setup('login');
    await guard.canActivate(ctx);
    await guard.canActivate(ctx);
    req.user = { userId: 'user-1' }; // same address, now signed in: a fresh counter
    expect(await guard.canActivate(ctx)).toBe(true);
  });
});
