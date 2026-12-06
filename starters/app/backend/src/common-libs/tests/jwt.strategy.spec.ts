import { JwtStrategy } from '../jwt';
import { UserRole } from '../user-roles';
import { fakeConfig } from './fake-config';

describe('JwtStrategy', () => {
  it('turns a verified token payload into the user on the request', () => {
    const strategy = new JwtStrategy(fakeConfig({ 'jwt.accessTokenSecret': 'access-secret-16-chars' }));
    expect(strategy.validate({ sub: 'u1', email: 'a@example.org', role: UserRole.ADMIN })).toEqual({ userId: 'u1', email: 'a@example.org', roles: [UserRole.ADMIN] });
  });
});
