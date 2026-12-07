import type { PrismaClient } from '@prisma/client';
import { Router } from 'express';
import type { KvService } from 'common-libs/redis';
import { healthController } from './health.controller';

/** Both public. Mounted at /v1/health in app.ts. */
export function healthRoutes(d: { prisma: PrismaClient; kv: KvService }): Router {
  const c = healthController(d.prisma, d.kv);
  const router = Router();
  router.get('/', c.check);
  router.get('/live', c.live);
  return router;
}
