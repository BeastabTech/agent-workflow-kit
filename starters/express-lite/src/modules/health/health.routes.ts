import { Router } from 'express';
import * as health from './health.controller';

/** URLs of the module and the middleware each one runs. Mounted at /v1/health in app.ts. */
export function healthRoutes(): Router {
  const router = Router();
  router.get('/', health.check);
  return router;
}
