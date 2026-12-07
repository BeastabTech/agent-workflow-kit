import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from 'common-libs/jwt';
import { PrismaService } from 'common-libs/prisma';
import { KvService } from 'common-libs/redis';

export class HealthDto {
  db!: 'up';
  /** "memory" means Redis is off or unreachable and limits are counted per process. */
  redis!: 'redis' | 'memory';
}

export class LiveDto {
  status!: 'up';
}

@ApiTags('Health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly kvService: KvService) {}

  /**
   * Readiness: "can this copy serve requests?". Public. A database failure answers 500, so a load
   * balancer stops sending traffic here until the database is back.
   */
  @Get('')
  @Public()
  async check(): Promise<HealthDto> {
    await this.prisma.$queryRaw`SELECT 1`;
    return { db: 'up', redis: await this.kvService.ping() };
  }

  /**
   * Liveness: "is the process running?". Touches nothing else. Use it for "restart me if I hang":
   * a database outage must not make the platform restart a healthy API in a loop.
   */
  @Get('live')
  @Public()
  live(): LiveDto {
    return { status: 'up' };
  }
}
