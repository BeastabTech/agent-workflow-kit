import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from './user-role.enum';
import { ROLES_KEY } from './user-roles.decorator';

/** Runs after JwtAuthGuard. A route that names no role is open to every signed-in user. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!requiredRoles?.length) return true;
    const { user } = context.switchToHttp().getRequest<{ user?: { roles?: UserRole[] } }>();
    if (requiredRoles.some((role) => user?.roles?.includes(role))) return true;
    throw new ForbiddenException('You do not have access to this');
  }
}
