import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from './public.decorator';
import { UserEntity } from './user.entity';

export const USER_ID_HEADER = 'x-user-id';
const VALID_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Stand-in for real login: the caller says who they are in the `x-user-id` header and is believed.
 * It gives every request a user, so ownership rules, per-user limits and idempotency keys can be
 * built and tested without passwords or tokens. It proves nothing about identity: replace it with
 * a real token check (JwtAuthGuard in the full starter) before anything is exposed.
 *
 * Global guard: every route needs the header unless it is marked @Public().
 */
@Injectable()
export class HeaderAuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined>; user?: UserEntity }>();
    const userId = req.headers[USER_ID_HEADER];
    // The value ends up in storage keys and logs, so only a plain id is accepted.
    if (typeof userId !== 'string' || !VALID_ID.test(userId)) throw new UnauthorizedException(`Send your user id in the ${USER_ID_HEADER} header`);
    req.user = { userId };
    return true;
  }
}
