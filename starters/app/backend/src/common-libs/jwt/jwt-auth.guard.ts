import { ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import { IS_PUBLIC_KEY } from './public.decorator';

/** The message a client can rely on to know "use the refresh token now" instead of "sign in again". */
export const TOKEN_EXPIRED = 'TokenExpiredError';

/** Global guard: every route needs a valid access token unless it is marked @Public(). */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;
    return super.canActivate(context); // runs JwtStrategy, then handleRequest below
  }

  /** Passport calls this with the outcome. Turn its reasons into clear 401 messages. */
  override handleRequest<TUser>(err: unknown, user: TUser | false, info?: { name?: string }): TUser {
    if (err || !user) {
      if (info?.name === 'TokenExpiredError') throw new UnauthorizedException(TOKEN_EXPIRED);
      throw err instanceof Error ? err : new UnauthorizedException('Unauthorized');
    }
    return user;
  }
}
