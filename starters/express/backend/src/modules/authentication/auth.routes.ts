import { RequestHandler, Router } from 'express';
import type { RateLimitRule } from 'common-libs/constants';
import type { Auth } from 'common-libs/jwt';
import type { SessionService } from 'common-libs/session';
import { authController } from './auth.controller';
import type { AuthService } from './auth.service';

/**
 * URLs of the module and the middleware each one runs, in order. Mounted at /v1/auth in app.ts.
 * A route without auth() is public: register, login and refresh-token (called exactly when the
 * access token has expired). Those three are limited per address instead.
 */
export function authRoutes(d: { auth: AuthService; sessions: SessionService; guard: Auth; limit: (rule: RateLimitRule) => RequestHandler }): Router {
  const c = authController(d.auth, d.sessions);
  const router = Router();
  router.post('/register', d.limit('register'), c.register);
  router.post('/login', d.limit('login'), c.login);
  router.post('/refresh-token', d.limit('refreshToken'), c.refreshToken);
  router.post('/logout', d.guard(), c.logout);
  router.get('/me', d.guard(), c.me);
  router.get('/sessions', d.guard(), c.sessions);
  router.delete('/sessions', d.guard(), c.revokeOthers);
  router.delete('/sessions/:id', d.guard(), c.revokeOne);
  return router;
}
