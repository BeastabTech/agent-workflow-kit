import jwt, { SignOptions } from 'jsonwebtoken';
import type { AppConfig } from '../constants';
import { JwtPayloadDto, RefreshTokenPayloadDto } from './jwt.dto';

type Expiry = SignOptions['expiresIn'];

/**
 * Signs and checks the two tokens. Each has its own secret, so one can never be used in place of
 * the other: a refresh token sent as `Authorization: Bearer` fails the access check.
 * verify* throws jsonwebtoken's own errors (TokenExpiredError, JsonWebTokenError); auth() turns
 * them into 401 answers. HS256 with a short payload costs microseconds, so the sync calls are fine.
 */
export class TokenService {
  constructor(private readonly settings: AppConfig['jwt']) {}

  signAccess(payload: JwtPayloadDto): string {
    return jwt.sign({ ...payload }, this.settings.accessTokenSecret, { expiresIn: this.settings.accessTokenExpiry as Expiry });
  }

  signRefresh(payload: RefreshTokenPayloadDto): string {
    return jwt.sign({ ...payload }, this.settings.refreshTokenSecret, { expiresIn: this.settings.refreshTokenExpiry as Expiry });
  }

  verifyAccess(token: string): JwtPayloadDto {
    return jwt.verify(token, this.settings.accessTokenSecret, { algorithms: ['HS256'] }) as JwtPayloadDto;
  }

  verifyRefresh(token: string): RefreshTokenPayloadDto {
    return jwt.verify(token, this.settings.refreshTokenSecret, { algorithms: ['HS256'] }) as RefreshTokenPayloadDto;
  }
}
