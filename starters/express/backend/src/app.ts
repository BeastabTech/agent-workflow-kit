import type { PrismaClient } from '@prisma/client';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler, prismaErrors } from 'common-libs/api-response';
import type { AppConfig, RateLimitRule } from 'common-libs/constants';
import { corsOptions } from 'common-libs/cors';
import { createAuth, TokenService } from 'common-libs/jwt';
import { createLogger, requestLog } from 'common-libs/logger';
import { openApiRoutes } from 'common-libs/openapi';
import { globalRateLimit, KvService, rateLimit } from 'common-libs/redis';
import { SessionService } from 'common-libs/session';
import { authRoutes } from 'modules/authentication/auth.routes';
import { AuthService } from 'modules/authentication/auth.service';
import { healthRoutes } from 'modules/health/health.routes';
import { userRoutes } from 'modules/users/user.routes';
import { UserService } from 'modules/users/user.service';

/** What the app needs from outside. bootstrap makes the real ones; the end-to-end tests make their own. */
export interface AppDeps {
  config: AppConfig;
  prisma: PrismaClient;
  kv: KvService;
}

/** Every service, created once and handed to the routes that need it. No container: read it here. */
export function createServices({ config, prisma, kv }: AppDeps) {
  const tokens = new TokenService(config.jwt);
  const sessions = new SessionService(prisma, kv, config.session);
  return {
    tokens,
    sessions,
    auth: new AuthService(prisma, tokens, sessions, { env: config.app.env, login: config.login }),
    users: new UserService(prisma, sessions),
  };
}

/**
 * Builds the whole app and nothing else: no port, no process signals, no connections opened here.
 * The end-to-end tests call this too, so a test runs against exactly what production runs.
 *
 * Read it top to bottom: every request goes through these steps in this order. To follow a request
 * in the debugger, put a breakpoint in the route's controller.
 */
export function createApp(deps: AppDeps, services = createServices(deps)) {
  const { config, prisma, kv } = deps;
  const app = express();
  const logger = (area: string) => createLogger(area, config.log.level);
  const guard = createAuth(services.tokens, services.sessions); // guard() or guard(UserRole.ADMIN) on a route
  const limit = (rule: RateLimitRule) => rateLimit(kv, rule, config.rateLimit[rule]);

  // Behind a proxy every request arrives from the proxy's address, so rate limits would count all
  // callers as one. Trusting exactly that many hops makes req.ip the caller's address again.
  if (config.app.trustProxyHops > 0) app.set('trust proxy', config.app.trustProxyHops);

  app.use(helmet()); // safe browser headers; also removes "X-Powered-By: Express"
  app.use(cors(corsOptions(config)));
  app.use(requestLog(logger('Http'))); // request id + one log line per answer
  app.use(globalRateLimit(kv, config.globalRateLimit)); // per address, every route, before any other work
  app.use(express.json({ limit: config.app.bodyLimit }));

  // Routes: one router per module, every path under /v1. Inside each router: guard, then limits, then the handler.
  app.use(openApiRoutes()); // /docs and /docs-json
  app.use('/v1/health', healthRoutes({ prisma, kv }));
  app.use('/v1/auth', authRoutes({ auth: services.auth, sessions: services.sessions, guard, limit }));
  app.use('/v1/users', userRoutes({ users: services.users, guard, kv, config }));

  app.use(notFoundHandler); // after every router: nothing matched
  app.use(prismaErrors); // a known database error (duplicate, missing row) becomes 409 / 404 / 400
  app.use(errorHandler(logger('Error'), config.app.env === 'production')); // last: every error ends here
  return app;
}
