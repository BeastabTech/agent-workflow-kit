import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, UserEntity } from '../../jwt';
import { SESSION_ENDED, SessionGuard, SessionService } from '..';
import { UserRole } from '../../user-roles';

function contextWith(user?: Partial<UserEntity>, isPublic = false) {
  const handler = () => undefined;
  if (isPublic) Reflect.defineMetadata(IS_PUBLIC_KEY, true, handler);
  return { getHandler: () => handler, getClass: () => class {}, switchToHttp: () => ({ getRequest: () => ({ user }) }) } as unknown as ExecutionContext;
}

function setup(state: { email: string; role: UserRole } | null) {
  const sessionService = { resolve: jest.fn(async () => state) };
  return { guard: new SessionGuard(new Reflector(), sessionService as unknown as SessionService), sessionService };
}

describe('SessionGuard', () => {
  const fromToken = () => ({ userId: 'u1', sessionId: 's1', email: 'old@example.org', roles: [UserRole.USER] });

  it('lets a @Public() route through without looking anything up', async () => {
    const { guard, sessionService } = setup(null);
    expect(await guard.canActivate(contextWith(undefined, true))).toBe(true);
    expect(sessionService.resolve).not.toHaveBeenCalled();
  });
  it('valid session: replaces the role and email from the token with the current ones', async () => {
    const { guard, sessionService } = setup({ email: 'new@example.org', role: UserRole.ADMIN });
    const user = fromToken();
    expect(await guard.canActivate(contextWith(user))).toBe(true);
    expect(user).toMatchObject({ email: 'new@example.org', roles: [UserRole.ADMIN] });
    expect(sessionService.resolve).toHaveBeenCalledWith('u1', 's1');
    expect(Object.keys(sessionService)).toEqual(['resolve']); // one call per request, nothing else
  });
  it('revoked session or switched-off user: 401 with the "sign in again" message, not the refresh cue', async () => {
    const { guard, sessionService } = setup(null);
    const error = await guard.canActivate(contextWith(fromToken())).catch((e) => e);
    expect(error).toBeInstanceOf(UnauthorizedException);
    expect(error.message).toBe(SESSION_ENDED);
    expect(error.message).not.toBe('TokenExpiredError');
  });
  it('no user on the request: 401', async () => {
    await expect(setup(null).guard.canActivate(contextWith(undefined))).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('when the lookup itself fails the request fails: a check that cannot be made is not skipped', async () => {
    const { guard, sessionService } = setup(null);
    sessionService.resolve.mockRejectedValue(new Error('database down'));
    await expect(guard.canActivate(contextWith(fromToken()))).rejects.toThrow('database down');
  });
});
