import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFoundHandler } from 'common-libs/api-response';
import constants, { AppConfig } from 'common-libs/constants';
import { corsOptions } from 'common-libs/cors';
import { createLogger, requestLog } from 'common-libs/logger';
import { rateLimit } from 'common-libs/rate-limit';
import { healthRoutes } from 'modules/health/health.routes';

/**
 * Builds the whole app and nothing else: no port, no process signals. The end-to-end tests call
 * this too, so a test runs against exactly what production runs.
 *
 * Read it top to bottom: every request goes through these steps in this order.
 * Services are created once, here, and handed to the routes that need them. To follow a request in
 * the debugger, put a breakpoint in the route's controller.
 */
export function createApp(config: AppConfig = constants()) {
  const app = express();
  const logger = (area: string) => createLogger(area, config.log.level);

  // Behind a proxy every request arrives from the proxy's address, so the rate limit would count all
  // callers as one. Trusting exactly that many hops makes req.ip the caller's address again.
  if (config.app.trustProxyHops > 0) app.set('trust proxy', config.app.trustProxyHops);

  app.use(helmet()); // safe browser headers; also removes "X-Powered-By: Express"
  app.use(cors(corsOptions(config)));
  app.use(requestLog(logger('Http'))); // request id + one log line per answer
  app.use(rateLimit({ name: 'global', ...config.globalRateLimit })); // before parsing: a flood costs little
  app.use(express.json({ limit: config.app.bodyLimit }));

  // Services: one instance each, created here. Example:
  //   const notes = new NotesService(logger('Notes'), config.pagination);

  // Routes: one router per module, every path under /v1.
  app.use('/v1/health', healthRoutes());
  //   app.use('/v1/notes', notesRoutes({ notes }));

  app.use(notFoundHandler); // after every router: nothing matched
  app.use(errorHandler(logger('Error'), config.app.env === 'production')); // last: every error ends here
  return app;
}
