import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UserEntity } from 'common-libs/jwt';
import { fakeConfig } from 'common-libs/constants/tests/fake-config';
import { fakeDb } from 'common-libs/session/tests/fake-db';
import { UserRole } from 'common-libs/user-roles';
import { hashPassword } from 'common-libs/utils/password';
import { KvService } from 'common-libs/redis';
import { AuthService } from '../auth.service';
import { LoginAttemptsService } from '../login-attempts.service';

const ACCESS = 'access-secret-16-chars';
const REFRESH = 'refresh-secret-16-chars';

// The database is two in-memory arrays (fake-db.ts) under the real SessionService: these tests are about the service's own rules.
async function setup(existing = true, extraConfig: Record<string, unknown> = {}) {
  const config = fakeConfig({ 'redis.url': '', 'jwt.refreshTokenSecret': REFRESH, 'jwt.refreshTokenExpiry': '7d', 'login.devMasterPassword': '', ...extraConfig });
  const db = fakeDb(config);
  if (existing) await db.user.create({ data: { id: 'u1', email: 'a@example.org', name: 'A', role: 'USER', passwordHash: await hashPassword('password1') } });
  const jwt = new JwtService({ secret: ACCESS, signOptions: { expiresIn: '15m' } });
  const attempts = new LoginAttemptsService(new KvService(config, () => db.clock.now), config);
  const service = new AuthService(db.prisma, jwt, config, db.sessionService, attempts);
  const signIn = () => service.signIn({ email: 'a@example.org', password: 'password1' }, { userAgent: 'jest', ip: '127.0.0.1' });
  const caller = (accessToken: string): UserEntity => {
    const payload = jwt.verify<{ sub: string; email: string; role: UserRole; sid: string }>(accessToken);
    return { userId: payload.sub, email: payload.email, roles: [payload.role], sessionId: payload.sid };
  };
  return { ...db, service, jwt, signIn, caller };
}

describe('AuthService', () => {
  describe('signIn lockout (per account, not per address)', () => {
    it('after 5 wrong passwords the account answers 429, even to the right password', async () => {
      const { service, signIn } = await setup();
      for (let i = 0; i < 5; i++) await expect(service.signIn({ email: 'a@example.org', password: 'wrong-pass' })).rejects.toThrow(UnauthorizedException);
      await expect(signIn()).rejects.toMatchObject({ status: 429 });
    });
    it('an unknown email is counted and locked the same way, so the lockout does not reveal which emails exist', async () => {
      const { service } = await setup();
      for (let i = 0; i < 5; i++) await expect(service.signIn({ email: 'nobody@example.org', password: 'wrong-pass' })).rejects.toThrow(UnauthorizedException);
      await expect(service.signIn({ email: 'nobody@example.org', password: 'wrong-pass' })).rejects.toMatchObject({ status: 429 });
    });
    it('a successful login clears the failures', async () => {
      const { service, signIn } = await setup();
      for (let i = 0; i < 4; i++) await expect(service.signIn({ email: 'a@example.org', password: 'wrong-pass' })).rejects.toThrow(UnauthorizedException);
      await signIn();
      for (let i = 0; i < 4; i++) await expect(service.signIn({ email: 'a@example.org', password: 'wrong-pass' })).rejects.toThrow(UnauthorizedException);
      await expect(signIn()).resolves.toMatchObject({ user: { email: 'a@example.org' } });
    });
  });

  it('register: stores a hash, makes a USER, lower-cases the email, returns both tokens and no hash', async () => {
    const { service, user, jwt } = await setup(false);
    const out = await service.register({ email: 'A@Example.org', password: 'password1', name: 'A' });
    const saved = user.create.mock.calls[0][0].data;
    expect(saved).toMatchObject({ email: 'a@example.org', role: 'USER' });
    expect(saved.passwordHash).not.toBe('password1');
    expect(JSON.stringify(out.user)).not.toMatch(/Hash/);
    expect(jwt.verify(out.accessToken)).toMatchObject({ sub: 'u1', email: 'a@example.org', role: 'USER' });
    expect(jwt.verify(out.refreshToken, { secret: REFRESH })).toMatchObject({ sub: 'u1' });
  });
  it('register: refuses an email that is already used', async () => {
    const { service } = await setup();
    await expect(service.register({ email: 'a@example.org', password: 'password1', name: 'A' })).rejects.toBeInstanceOf(ConflictException);
  });
  it('login: same error for a wrong password and an unknown email, so nobody can probe which emails exist', async () => {
    const wrong = await (await setup()).service.signIn({ email: 'a@example.org', password: 'nope-nope' }).catch((e) => e);
    const unknown = await (await setup(false)).service.signIn({ email: 'x@example.org', password: 'password1' }).catch((e) => e);
    expect(wrong).toBeInstanceOf(UnauthorizedException);
    expect(unknown.message).toBe(wrong.message);
  });
  describe('development master password', () => {
    const master = { 'login.devMasterPassword': '157878' };

    it('signs in to an existing account in development', async () => {
      const { service } = await setup(true, { ...master, 'app.env': 'development' });
      expect((await service.signIn({ email: 'a@example.org', password: '157878' })).user.email).toBe('a@example.org');
    });
    it('does nothing in production, even if it were set', async () => {
      const { service } = await setup(true, { ...master, 'app.env': 'production' });
      await expect(service.signIn({ email: 'a@example.org', password: '157878' })).rejects.toBeInstanceOf(UnauthorizedException);
    });
    it('does not create or reveal accounts: an unknown email is still refused', async () => {
      const { service } = await setup(false, { ...master, 'app.env': 'development' });
      await expect(service.signIn({ email: 'nobody@example.org', password: '157878' })).rejects.toBeInstanceOf(UnauthorizedException);
    });
    it('is off when not configured: an empty password never matches', async () => {
      const { service } = await setup(true, { 'app.env': 'development' });
      await expect(service.signIn({ email: 'a@example.org', password: '' })).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
  it('the two tokens are not interchangeable: each is signed with its own secret', async () => {
    const { service, jwt } = await setup();
    const out = await service.signIn({ email: 'a@example.org', password: 'password1' });
    expect(() => jwt.verify(out.refreshToken)).toThrow(); // as an access token
    await expect(service.refreshToken({ refreshToken: out.accessToken })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('register: the new user is recorded as their own creator', async () => {
    const { service, user } = await setup(false);
    await service.register({ email: 'new@example.org', password: 'password1', name: 'N' });
    expect(user.create.mock.calls[0][0].data).toMatchObject({ createdBy: 'new@example.org', updatedBy: 'new@example.org' });
  });
  it('login: a deactivated account is refused, and the master password does not get around it', async () => {
    const { service, users, signIn } = await setup(true, { 'login.devMasterPassword': '157878', 'app.env': 'development' });
    users[0].isActive = false;
    await expect(signIn()).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.signIn({ email: 'a@example.org', password: '157878' })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('login: opens a session, and both tokens carry its id', async () => {
    const { signIn, jwt, sessions } = await setup();
    const out = await signIn();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ userId: 'u1', userAgent: 'jest', ip: '127.0.0.1', revokedAt: null });
    expect(jwt.verify<{ sid: string }>(out.accessToken).sid).toBe(sessions[0].id);
    expect(jwt.verify<{ sid: string }>(out.refreshToken, { secret: REFRESH }).sid).toBe(sessions[0].id);
  });
  it('a second login is a second session: the first device stays signed in', async () => {
    const { service, signIn, sessions } = await setup();
    const first = await signIn();
    await signIn();
    expect(sessions.filter((s) => !s.revokedAt)).toHaveLength(2);
    await expect(service.refreshToken({ refreshToken: first.refreshToken })).resolves.toBeDefined();
  });
  it('only a hash of the refresh token is stored', async () => {
    const { signIn, sessions } = await setup();
    const out = await signIn();
    expect(sessions[0].refreshTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(sessions[0].refreshTokenHash).not.toBe(out.refreshToken);
  });
  it('refresh: gives a new pair for the same session, and the old refresh token stops working', async () => {
    const { service, signIn, jwt, sessions } = await setup();
    const first = await signIn();
    const second = await service.refreshToken({ refreshToken: first.refreshToken });
    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(sessions).toHaveLength(1);
    expect(jwt.verify<{ sid: string }>(second.accessToken).sid).toBe(sessions[0].id);
    await expect(service.refreshToken({ refreshToken: first.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('refresh: reusing an old token signs the user out on every device, so a stolen copy is useless too', async () => {
    const { service, signIn, sessions } = await setup();
    const first = await signIn();
    const otherDevice = await signIn();
    const second = await service.refreshToken({ refreshToken: first.refreshToken });
    await service.refreshToken({ refreshToken: first.refreshToken }).catch(() => undefined); // the reuse
    expect(sessions.every((s) => s.revokedAt)).toBe(true);
    await expect(service.refreshToken({ refreshToken: second.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.refreshToken({ refreshToken: otherDevice.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('refresh: the same token sent twice at the same moment wins exactly once', async () => {
    const { service, signIn } = await setup();
    const first = await signIn();
    const results = await Promise.allSettled([service.refreshToken({ refreshToken: first.refreshToken }), service.refreshToken({ refreshToken: first.refreshToken })]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
  });
  it('refresh: refused for a deactivated user and for a signed-out session, without signing other devices out', async () => {
    const { service, signIn, users, caller, sessions } = await setup();
    const first = await signIn();
    const second = await signIn();
    await service.logout(caller(first.accessToken));
    await expect(service.refreshToken({ refreshToken: first.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
    expect(sessions.filter((s) => !s.revokedAt)).toHaveLength(1); // a signed-out token is not a "reuse"
    users[0].isActive = false;
    await expect(service.refreshToken({ refreshToken: second.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('logout: ends this session only; its access token is refused at once, the other device goes on', async () => {
    const { service, signIn, caller, sessionService } = await setup();
    const here = await signIn();
    const there = await signIn();
    const me = caller(here.accessToken);
    expect(await sessionService.resolve(me.userId, me.sessionId)).not.toBeNull();
    await service.logout(me);
    expect(await sessionService.resolve(me.userId, me.sessionId)).toBeNull();
    await expect(service.refreshToken({ refreshToken: here.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.refreshToken({ refreshToken: there.refreshToken })).resolves.toBeDefined();
  });
  it('refresh: rubbish is a 401, not a crash', async () => {
    await expect((await setup()).service.refreshToken({ refreshToken: 'not-a-token' })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
