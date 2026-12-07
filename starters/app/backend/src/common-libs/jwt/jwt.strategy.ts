import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { JwtPayloadDto } from './jwt.dto';
import { UserEntity } from './user.entity';

/**
 * How an access token is read and checked. Passport takes the token from
 * `Authorization: Bearer <token>`, verifies signature and expiry with the access secret, then
 * calls validate(). What validate() returns becomes req.user.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('jwt.accessTokenSecret'),
    });
  }

  validate(payload: JwtPayloadDto): UserEntity {
    return { userId: payload.sub, email: payload.email, roles: [payload.role], sessionId: payload.sid };
  }
}
