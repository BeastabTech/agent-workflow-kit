import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HeaderAuthGuard, IS_PUBLIC_KEY, UserEntity } from '../auth';

function contextWith(header: unknown, isPublic = false) {
  const handler = () => undefined;
  if (isPublic) Reflect.defineMetadata(IS_PUBLIC_KEY, true, handler);
  const req: { headers: Record<string, unknown>; user?: UserEntity } = { headers: { 'x-user-id': header } };
  const ctx = { getHandler: () => handler, getClass: () => class {}, switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
  return { ctx, req };
}

describe('HeaderAuthGuard', () => {
  const guard = new HeaderAuthGuard(new Reflector());

  it('puts the caller on the request', () => {
    const { ctx, req } = contextWith('user-1');
    expect(guard.canActivate(ctx)).toBe(true);
    expect(req.user).toEqual({ userId: 'user-1' });
  });
  it('refuses a missing, empty, repeated or odd header', () => {
    for (const bad of [undefined, '', ['a', 'b'], 'has space', 'a'.repeat(65), '../x']) {
      expect(() => guard.canActivate(contextWith(bad).ctx)).toThrow(UnauthorizedException);
    }
  });
  it('lets a @Public() route through without the header', () => {
    expect(guard.canActivate(contextWith(undefined, true).ctx)).toBe(true);
  });
});
