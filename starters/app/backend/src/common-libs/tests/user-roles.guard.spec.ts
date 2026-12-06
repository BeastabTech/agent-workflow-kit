import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, RolesGuard, UserRole } from '../user-roles';

function contextWith(roles: UserRole[] | undefined, required?: UserRole[]) {
  const handler = () => undefined;
  if (required) Reflect.defineMetadata(ROLES_KEY, required, handler);
  return { getHandler: () => handler, getClass: () => class {}, switchToHttp: () => ({ getRequest: () => ({ user: roles && { roles } }) }) } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  it('allows any signed-in user when the route names no role (@Auth() or nothing)', () => {
    expect(guard.canActivate(contextWith([UserRole.USER]))).toBe(true);
    expect(guard.canActivate(contextWith([UserRole.USER], []))).toBe(true);
  });
  it('allows a user whose role is listed', () => {
    expect(guard.canActivate(contextWith([UserRole.ADMIN], [UserRole.ADMIN]))).toBe(true);
  });
  it('refuses a user whose role is not listed, and a request with no user', () => {
    expect(() => guard.canActivate(contextWith([UserRole.USER], [UserRole.ADMIN]))).toThrow(ForbiddenException);
    expect(() => guard.canActivate(contextWith(undefined, [UserRole.ADMIN]))).toThrow(ForbiddenException);
  });
});
