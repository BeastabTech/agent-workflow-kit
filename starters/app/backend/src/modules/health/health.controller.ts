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

@ApiTags('Health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly kvService: KvService) {}

  /** Public, for load balancers and "is it up?" checks. A database failure answers 500. */
  @Get('')
  @Public()
  async check(): Promise<HealthDto> {
    await this.prisma.$queryRaw`SELECT 1`;
    return { db: 'up', redis: await this.kvService.ping() };
  }
}
