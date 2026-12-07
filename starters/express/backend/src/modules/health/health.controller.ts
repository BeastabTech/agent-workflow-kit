import type { PrismaClient } from '@prisma/client';
import type { Request, Response } from 'express';
import { ok } from 'common-libs/api-response';
import type { KvService } from 'common-libs/redis';

export const healthController = (prisma: PrismaClient, kv: KvService) => ({
  /**
   * Readiness: "can this copy serve requests?". Public. A database failure answers 500, so a load
   * balancer stops sending traffic here until the database is back.
   * redis: "memory" means Redis is off or unreachable and limits are counted per process.
   */
  check: async (_req: Request, res: Response) => {
    await prisma.$queryRaw`SELECT 1`;
    ok(res, { db: 'up' as const, redis: await kv.ping() });
  },
  /**
   * Liveness: "is the process running?". Touches nothing else. Use it for "restart me if I hang":
   * a database outage must not make the platform restart a healthy API in a loop.
   */
  live: (_req: Request, res: Response) => ok(res, { status: 'up' as const }),
});
