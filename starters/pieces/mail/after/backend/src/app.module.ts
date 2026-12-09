import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { AllExceptionsFilter, ResponseInterceptor } from 'common-libs/api-response';
import constants from 'common-libs/constants';
import { JwtAuthGuard, JwtStrategy } from 'common-libs/jwt';
import { MailModule } from 'common-libs/mail';
import { PrismaModule } from 'common-libs/prisma';
import { GlobalRateLimitGuard, RateLimiterGuard, RedisModule } from 'common-libs/redis';
import { SessionGuard, SessionModule } from 'common-libs/session';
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
    MailModule,
    RedisModule,
    SessionModule,
    AuthModule,
    UserModule,
    HealthModule,
  ],
  providers: [
    JwtStrategy,
    // Global guards run in this order on every request:
    // 0. too many requests from this address, on any route (429): first, so a flood costs no token check
    // 1. is the token valid (401)  2. is that login still open, and what is the user's role now (401)
    // 3. may they call this route (403)  4. are they calling this route too often (429)
    // The route limiter is last so it can count per signed-in user.
    { provide: APP_GUARD, useClass: GlobalRateLimitGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: RateLimiterGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
