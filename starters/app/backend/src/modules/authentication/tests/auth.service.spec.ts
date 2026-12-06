import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from 'common-libs/prisma';
import { fakeConfig } from 'common-libs/tests/fake-config';
import { hashPassword } from 'common-libs/utils/password';
import { AuthService } from '../auth.service';

const ACCESS = 'access-secret-16-chars';
const REFRESH = 'refresh-secret-16-chars';

// The database is one in-memory row behind jest functions: these tests are about the service's own rules.
async function setup(existing = true, extraConfig: Record<string, unknown> = {}) {
  let row: Record<string, unknown> | null = existing
    ? { id: 'u1', email: 'a@example.org', name: 'A', role: 'USER', passwordHash: await hashPassword('password1'), refreshTokenHash: null, createdAt: new Date(), updatedAt: new Date() }
    : null;
  const user = {
    findUnique: jest.fn(async () => row),
    create: jest.fn(async ({ data }) => (row = { id: 'u1', refreshTokenHash: null, createdAt: new Date(), updatedAt: new Date(), ...data })),
    update: jest.fn(async ({ data }) => (row = { ...row, ...data })),
    updateMany: jest.fn(async ({ data }) => (row = { ...row, ...data })),
  };
  const jwt = new JwtService({ secret: ACCESS, signOptions: { expiresIn: '15m' } });
  const config = fakeConfig({ 'jwt.refreshTokenSecret': REFRESH, 'jwt.refreshTokenExpiry': '7d', 'login.devMasterPassword': '', ...extraConfig });
  return { service: new AuthService({ user } as unknown as PrismaService, jwt, config), user, jwt, row: () => row };
}

describe('AuthService', () => {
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
  it('only a hash of the refresh token is stored', async () => {
    const { service, row } = await setup();
    const out = await service.signIn({ email: 'a@example.org', password: 'password1' });
    expect(row()?.refreshTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(row()?.refreshTokenHash).not.toBe(out.refreshToken);
  });
  it('refresh: gives a new pair, and the old refresh token stops working', async () => {
    const { service } = await setup();
    const first = await service.signIn({ email: 'a@example.org', password: 'password1' });
    const second = await service.refreshToken({ refreshToken: first.refreshToken });
    expect(second.refreshToken).not.toBe(first.refreshToken);
    await expect(service.refreshToken({ refreshToken: first.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('refresh: reusing an old token signs the user out, so a stolen copy is useless too', async () => {
    const { service, row } = await setup();
    const first = await service.signIn({ email: 'a@example.org', password: 'password1' });
    const second = await service.refreshToken({ refreshToken: first.refreshToken });
    await service.refreshToken({ refreshToken: first.refreshToken }).catch(() => undefined); // the reuse
    expect(row()?.refreshTokenHash).toBeNull();
    await expect(service.refreshToken({ refreshToken: second.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('logout: the refresh token no longer works', async () => {
    const { service } = await setup();
    const out = await service.signIn({ email: 'a@example.org', password: 'password1' });
    await service.logout('u1');
    await expect(service.refreshToken({ refreshToken: out.refreshToken })).rejects.toBeInstanceOf(UnauthorizedException);
  });
  it('refresh: rubbish is a 401, not a crash', async () => {
    await expect((await setup()).service.refreshToken({ refreshToken: 'not-a-token' })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
