import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, UserEntity } from '../jwt';
import { SessionService } from './session.service';

/** The 401 message for "this login no longer exists". Not the refresh cue: the client must sign in again. */
export const SESSION_ENDED = 'Session ended. Sign in again.';

/**
 * Global guard, runs right after JwtAuthGuard. The token proved who the caller was when it was
 * signed; this guard checks what is true now:
 * - the session was not signed out (logout, "sign out other devices", too many devices)
 * - the user still exists and is active
 * and it replaces the role and email from the token with the current ones, so a role change
 * works on the next request and not only after the token expires.
 *
 * It runs on every request, so it must stay cheap: normally two cache reads and no database call.
 * The numbers are in SessionService.
 */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessionService: SessionService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;
    const { user } = context.switchToHttp().getRequest<{ user?: UserEntity }>();
    const state = user && (await this.sessionService.resolve(user.userId, user.sessionId));
    if (!user || !state) throw new UnauthorizedException(SESSION_ENDED);
    user.email = state.email;
    user.roles = [state.role];
    return true;
  }
}
