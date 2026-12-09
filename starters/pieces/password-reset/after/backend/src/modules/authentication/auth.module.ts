import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordResetService } from './password-reset.service';

@Module({
  imports: [
    // Default secret and expiry are those of the ACCESS token. The refresh token is signed with
    // its own secret in auth.service.ts, so one can never be used in place of the other.
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.get<string>('jwt.accessTokenSecret'),
        signOptions: { expiresIn: config.get<string>('jwt.accessTokenExpiry') },
      }),
    }),
  ],
  controllers: [AuthController],
  // One provider per line: `starter add` pieces each add their own line here.
  providers: [
    AuthService,
    PasswordResetService,
  ],
  exports: [AuthService],
})
export class AuthModule {}
