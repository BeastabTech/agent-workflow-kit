import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, JwtAuthGuard, TOKEN_EXPIRED } from '../jwt';

// The token check itself is Passport's and is covered end to end (tests/e2e). Here: our own two decisions.
describe('JwtAuthGuard', () => {
  const guard = new JwtAuthGuard(new Reflector());

  it('lets a @Public() route through without looking for a token', () => {
    const handler = () => undefined;
    Reflect.defineMetadata(IS_PUBLIC_KEY, true, handler);
    const ctx = { getHandler: () => handler, getClass: () => class {} } as unknown as ExecutionContext;
    expect(guard.canActivate(ctx)).toBe(true);
  });
  it('returns the user when the token was good', () => {
    const user = { userId: 'u1' };
    expect(guard.handleRequest(null, user)).toBe(user);
  });
  it('says so when the token has expired, so the client knows to refresh', () => {
    expect(() => guard.handleRequest(null, false, { name: 'TokenExpiredError' })).toThrow(new UnauthorizedException(TOKEN_EXPIRED));
  });
  it('answers a plain 401 for a missing or forged token', () => {
    expect(() => guard.handleRequest(null, false, { name: 'JsonWebTokenError' })).toThrow(new UnauthorizedException('Unauthorized'));
    expect(() => guard.handleRequest(null, false)).toThrow(UnauthorizedException);
  });
});
