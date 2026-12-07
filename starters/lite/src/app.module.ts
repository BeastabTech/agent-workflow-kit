import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { AllExceptionsFilter, ResponseInterceptor } from 'common-libs/api-response';
import constants from 'common-libs/constants';
import { validateEnvironment } from 'common-libs/validation';
import { HealthModule } from 'modules/health/health.module';

@Module({
  imports: [
    // Reads .env (if there is one), checks it once at boot, and makes ConfigService available everywhere.
    // `load: [constants]` is why code asks for config.get('pagination.maxLimit') and never reads the environment itself.
    ConfigModule.forRoot({ isGlobal: true, load: [constants], validate: validateEnvironment }),
    HealthModule,
    // A new feature: add its module here.
  ],
  providers: [
    // Global guards go here, as { provide: APP_GUARD, useClass: ... }. They run in the order listed:
    // too many from this address (429, first), who is calling (401), may they (403), how often on this route (429).
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
