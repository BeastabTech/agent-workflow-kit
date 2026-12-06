import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AllExceptionsFilter, ResponseInterceptor } from 'common-libs/api-response';
import constants from 'common-libs/constants';
import { JwtAuthGuard, JwtStrategy } from 'common-libs/jwt';
import { PrismaModule } from 'common-libs/prisma';
import { RateLimiterGuard, RedisModule } from 'common-libs/redis';
import { RolesGuard } from 'common-libs/user-roles';
import { validateEnvironment } from 'common-libs/validation';
import { AuthModule } from 'modules/authentication/auth.module';
import { HealthModule } from 'modules/health/health.module';
import { UserModule } from 'modules/users/user.module';

@Module({
  imports: [
    // Reads .env, checks it once at boot, and makes ConfigService available everywhere.
    // `load: [constants]` is why code asks for config.get('jwt.accessTokenSecret') and never reads the environment itself.
    ConfigModule.forRoot({ isGlobal: true, load: [constants], validate: validateEnvironment }),
    PrismaModule,
    RedisModule,
    AuthModule,
    UserModule,
    HealthModule,
  ],
  providers: [
    JwtStrategy,
    // Global guards run in this order on every request:
    // 1. who is calling (401)  2. may they call this route (403)  3. are they calling too often (429)
    // The rate limiter is last so it can count per signed-in user.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: RateLimiterGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
