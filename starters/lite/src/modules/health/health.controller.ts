import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';

export class HealthDto {
  status!: 'up';
}

@ApiTags('Health')
@Controller({ path: 'health', version: '1' })
export class HealthController {
  /** For "is it up?" checks. When the app gets a database or another dependency, check it here. */
  @Get('')
  check(): HealthDto {
    return { status: 'up' };
  }
}
