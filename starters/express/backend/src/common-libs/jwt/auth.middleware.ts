import type { RequestHandler } from 'express';
import { TokenExpiredError } from 'jsonwebtoken';
import { forbidden, unauthorized } from '../api-response/http-error';
import type { SessionService } from '../session';
import type { UserRole } from '../user-roles';
import type { TokenService } from './token.service';
import { UserEntity } from './user.entity';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** The caller, set by auth(). Undefined on a public route. */
      user?: UserEntity;
    }
  }
}

/** The message a client can rely on to know "use the refresh token now" instead of "sign in again". */
export const TOKEN_EXPIRED = 'TokenExpiredError';
/** The 401 message for "this login no longer exists". Not the refresh cue: the client must sign in again. */
export const SESSION_ENDED = 'Session ended. Sign in again.';

export type Auth = (...roles: UserRole[]) => RequestHandler;

/**
 * Builds `auth`, the middleware a protected route puts first:
 *   router.get('/', auth(UserRole.ADMIN), c.list);     only these roles
 *   router.get('/me', auth(), c.me);                    any signed-in user
 * A route without auth() is public. Three checks, in this order, each with its own 401 or 403:
 *   1. the access token: signature and expiry (401 "TokenExpiredError" = refresh now);
 *   2. the session it names is still open and the user still active (401 "Session ended...");
 *      cheap: normally two cache reads, see SessionService. The email and role come from here,
 *      not from the token, so a role change works on the next request;
 *   3. the role, when the route names any (403).
 * Then req.user is the caller.
 */
export function createAuth(tokens: TokenService, sessions: SessionService): Auth {
  return (...roles) =>
    async (req, _res, next) => {
      const [scheme, token] = (req.headers.authorization ?? '').split(' ');
      if (scheme !== 'Bearer' || !token) throw unauthorized();
      let payload;
      try {
        payload = tokens.verifyAccess(token);
      } catch (error) {
        throw unauthorized(error instanceof TokenExpiredError ? TOKEN_EXPIRED : 'Unauthorized');
      }
      const state = await sessions.resolve(payload.sub, payload.sid);
      if (!state) throw unauthorized(SESSION_ENDED);
      req.user = { userId: payload.sub, email: state.email, roles: [state.role], sessionId: payload.sid };
      if (roles.length && !roles.some((role) => req.user?.roles.includes(role))) throw forbidden('You do not have access to this');
      next();
    };
}
