import { TokenExpiredError } from 'jsonwebtoken';
import constants from '../../constants';
import { UserRole } from '../../user-roles';
import { TokenService } from '../token.service';

// Made-up secrets for this spec only.
const settings = { ...constants().jwt, accessTokenSecret: 'spec-access-secret-0001', refreshTokenSecret: 'spec-refresh-secret-002' };
const access = { sub: 'u1', email: 'a@example.org', role: UserRole.USER, sid: 's1' };

describe('TokenService', () => {
  const tokens = new TokenService(settings);

  it('an access token verifies and carries its payload', () => {
    expect(tokens.verifyAccess(tokens.signAccess(access))).toMatchObject(access);
  });
  it('the two kinds can never stand in for each other', () => {
    expect(() => tokens.verifyAccess(tokens.signRefresh({ sub: 'u1', sid: 's1', jti: 'j' }))).toThrow();
    expect(() => tokens.verifyRefresh(tokens.signAccess(access))).toThrow();
  });
  it('an expired token throws TokenExpiredError, so auth() can say "refresh now"', () => {
    const old = new TokenService({ ...settings, accessTokenExpiry: '-1s' }).signAccess(access);
    expect(() => tokens.verifyAccess(old)).toThrow(TokenExpiredError);
  });
  it('two refresh tokens for the same session differ when their jti differs', () => {
    expect(tokens.signRefresh({ sub: 'u1', sid: 's1', jti: 'a' })).not.toBe(tokens.signRefresh({ sub: 'u1', sid: 's1', jti: 'b' }));
  });
});
