import type { Request, Response } from 'express';
import { ok } from 'common-libs/api-response';
import type { SessionMetaDto, SessionService } from 'common-libs/session';
import { parse } from 'common-libs/validation';
import { refreshTokenBody, registerBody, sessionIdParams, signInBody } from './auth.schemas';
import type { AuthService } from './auth.service';

/** Where a login came from, for the list of signed-in devices. */
const metaOf = (req: Request): SessionMetaDto => ({ userAgent: req.get('user-agent'), ip: req.ip });

/** Thin: read the request, call one service method, answer. Routes after auth() have req.user set. */
export const authController = (auth: AuthService, sessions: SessionService) => ({
  register: async (req: Request, res: Response) => ok(res, await auth.register(parse(registerBody, req.body), metaOf(req)), { statusCode: 201 }),
  // A login creates nothing, so 200, not 201.
  login: async (req: Request, res: Response) => ok(res, await auth.signIn(parse(signInBody, req.body), metaOf(req))),
  refreshToken: async (req: Request, res: Response) => ok(res, await auth.refreshToken(parse(refreshTokenBody, req.body))),
  logout: async (req: Request, res: Response) => ok(res, await auth.logout(req.user!)),
  me: async (req: Request, res: Response) => ok(res, await auth.getLoggedInUser(req.user!.userId)),
  /** The caller's signed-in devices, most recently used first. */
  sessions: async (req: Request, res: Response) => ok(res, await sessions.list(req.user!.userId, req.user!.sessionId)),
  /** Sign out every device except the one making this request. */
  revokeOthers: async (req: Request, res: Response) => ok(res, { revoked: await sessions.revokeAll(req.user!.userId, req.user!.sessionId) }),
  /** Sign out one device. Only the caller's own sessions can be named. */
  revokeOne: async (req: Request, res: Response) => ok(res, await sessions.revoke(req.user!.userId, parse(sessionIdParams, req.params).id)),
});
