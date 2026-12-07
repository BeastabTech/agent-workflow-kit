import { JwtStrategy } from '..';
import { UserRole } from '../../user-roles';
import { fakeConfig } from '../../constants/tests/fake-config';

describe('JwtStrategy', () => {
  it('turns a verified token payload into the user on the request', () => {
    const strategy = new JwtStrategy(fakeConfig({ 'jwt.accessTokenSecret': 'access-secret-16-chars' }));
    expect(strategy.validate({ sub: 'u1', email: 'a@example.org', role: UserRole.ADMIN, sid: 's1' })).toEqual({ userId: 'u1', email: 'a@example.org', roles: [UserRole.ADMIN], sessionId: 's1' });
  });
});
