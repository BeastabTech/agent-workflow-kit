// End-to-end: real HTTP requests against the whole app and a real Postgres.
// These tests cover what unit specs cannot: routing, guards in order, validation, the response shape.
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { setupApp } from 'common-libs/bootstrap';
import { hashPassword } from 'common-libs/utils/password';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

const db = new PrismaClient();
const LATER = new Date(Date.now() + 24 * 60 * 60 * 1000); // expiresAt for sessions these tests create directly
const PASSWORD = 'Password123!'; // awk-allow-secret: made-up password for users this test creates
let app: INestApplication;
let adminToken: string;
let userToken: string;
let userRefreshToken: string;
let adminId: string;
let userId: string;
let loginLimit: number;

const api = () => request(app.getHttpServer());
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
/**
 * One more signed-in device for a user, without calling the login route (it is rate limited, and
 * these tests need many devices): a session row plus an access token that names it.
 */
const device = async (email: string, userAgent = 'jest'): Promise<string> => {
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  const session = await db.session.create({ data: { userId: user.id, refreshTokenHash: randomUUID(), userAgent, expiresAt: LATER } });
  return app.get(JwtService, { strict: false }).signAsync({ sub: user.id, email, role: user.role, sid: session.id });
};

beforeAll(async () => {
  await db.user.deleteMany();
  const admin = await db.user.create({ data: { email: 'admin@example.com', name: 'Admin', role: 'ADMIN', passwordHash: await hashPassword(PASSWORD) } });
  adminId = admin.id;

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = setupApp(moduleRef.createNestApplication()); // the same setup the real app uses
  await app.init();
  loginLimit = app.get(ConfigService).get<number>('rateLimit.login.points') as number;
});

afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

describe('basics', () => {
  it('health is public and reports the database and the counter store', async () => {
    const res = await api().get('/v1/health').expect(200);
    expect(res.body).toEqual({ statusCode: 200, status: 'success', message: 'Success', data: { db: 'up', redis: 'memory' } });
  });
  it('health/live is public and touches nothing: "is the process running?"', async () => {
    const res = await api().get('/v1/health/live').expect(200);
    expect(res.body.data).toEqual({ status: 'up' });
  });
  it('any other route answers 401 without a token, in the same shape', async () => {
    const res = await api().get('/v1/users').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, status: 'fail', data: null });
  });
  it('the API description is served for the frontend type generator', async () => {
    const res = await api().get('/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(expect.arrayContaining(['/v1/auth/login', '/v1/auth/refresh-token', '/v1/auth/sessions', '/v1/auth/sessions/{id}', '/v1/users', '/v1/users/{id}']));
  });
});

describe('auth', () => {
  it('register: 400 with every problem listed, and unknown properties refused', async () => {
    const res = await api().post('/v1/auth/register').send({ email: 'nope', password: 'short', name: 'A', isAdmin: true }).expect(400);
    expect(res.body.message).toBe('Validation failed');
    expect(res.body.data.errors.join(' ')).toMatch(/email.*password|password.*email/s);
    expect(res.body.data.errors.join(' ')).toMatch(/isAdmin should not exist/);
  });
  it('register: 201, a USER, both tokens, no hash of any kind', async () => {
    const res = await api().post('/v1/auth/register').send({ email: 'User@Example.com', password: PASSWORD, name: 'User' }).expect(201);
    expect(res.body.statusCode).toBe(201);
    expect(res.body.data.user).toMatchObject({ email: 'user@example.com', role: 'USER' });
    expect(JSON.stringify(res.body)).not.toMatch(/Hash/);
    userToken = res.body.data.accessToken;
    userRefreshToken = res.body.data.refreshToken;
    userId = res.body.data.user.id;
  });
  it('register: the same email again is 409', async () => {
    await api().post('/v1/auth/register').send({ email: 'user@example.com', password: PASSWORD, name: 'User' }).expect(409);
  });
  it('login: 200 with tokens; a wrong password is 401', async () => {
    const res = await api().post('/v1/auth/login').send({ email: 'admin@example.com', password: PASSWORD }).expect(200);
    adminToken = res.body.data.accessToken;
    await api().post('/v1/auth/login').send({ email: 'admin@example.com', password: 'wrong-password' }).expect(401);
  });
  it('the development master password signs in to any existing account, and to no unknown one', async () => {
    const res = await api().post('/v1/auth/login').send({ email: 'admin@example.com', password: '157878' }).expect(200);
    expect(res.body.data.user.email).toBe('admin@example.com');
    await api().post('/v1/auth/login').send({ email: 'nobody@example.com', password: '157878' }).expect(401);
  });
  it('me: returns the caller', async () => {
    const res = await api().get('/v1/auth/me').set(as(userToken)).expect(200);
    expect(res.body.data).toMatchObject({ id: userId, email: 'user@example.com' });
  });
  it('a forged token and a refresh token used as an access token are both refused', async () => {
    await api().get('/v1/auth/me').set(as(`${adminToken.slice(0, -3)}abc`)).expect(401);
    await api().get('/v1/auth/me').set(as(userRefreshToken)).expect(401);
  });
  it('an expired access token answers 401 "TokenExpiredError", the signal to refresh', async () => {
    const config = app.get(ConfigService);
    const expired = await new JwtService().signAsync({ sub: userId, email: 'user@example.com', role: 'USER', sid: 'any' }, { secret: config.get<string>('jwt.accessTokenSecret'), expiresIn: '-1s' });
    const res = await api().get('/v1/auth/me').set(as(expired)).expect(401);
    expect(res.body.message).toBe('TokenExpiredError');
  });
  it('a token that is signed correctly but names no open session is refused: the signature alone is not enough', async () => {
    const config = app.get(ConfigService);
    const noSession = await new JwtService().signAsync({ sub: userId, email: 'user@example.com', role: 'USER', sid: '00000000-0000-4000-8000-00000000ffff' }, { secret: config.get<string>('jwt.accessTokenSecret'), expiresIn: '5m' });
    const res = await api().get('/v1/auth/me').set(as(noSession)).expect(401);
    expect(res.body.message).toBe('Session ended. Sign in again.');
  });
  it('refresh-token: gives a working new pair; the old refresh token then fails and signs the user out everywhere', async () => {
    const fresh = await api().post('/v1/auth/refresh-token').send({ refreshToken: userRefreshToken }).expect(200);
    await api().get('/v1/auth/me').set(as(fresh.body.data.accessToken)).expect(200);
    await api().post('/v1/auth/refresh-token').send({ refreshToken: userRefreshToken }).expect(401); // reuse
    await api().post('/v1/auth/refresh-token').send({ refreshToken: fresh.body.data.refreshToken }).expect(401); // signed out by the reuse
    await api().get('/v1/auth/me').set(as(fresh.body.data.accessToken)).expect(401); // and the access token with it
  });
  it('logout: needs a token; ends that login at once and no other', async () => {
    await api().post('/v1/auth/logout').expect(401);
    const phone = await api().post('/v1/auth/login').send({ email: 'user@example.com', password: PASSWORD }).expect(200);
    userToken = await device('user@example.com', 'laptop');
    await api().post('/v1/auth/logout').set(as(phone.body.data.accessToken)).expect(200);
    const res = await api().get('/v1/auth/me').set(as(phone.body.data.accessToken)).expect(401); // not "valid until it expires"
    expect(res.body.message).toBe('Session ended. Sign in again.');
    await api().post('/v1/auth/refresh-token').send({ refreshToken: phone.body.data.refreshToken }).expect(401);
    await api().get('/v1/auth/me').set(as(userToken)).expect(200); // the other device is untouched
  });
});

describe('sessions', () => {
  const login = (agent: string) => device('user@example.com', agent);
  const sessionsOf = async (token: string) => (await api().get('/v1/auth/sessions').set(as(token)).expect(200)).body.data as { id: string; userAgent: string; current: boolean }[];

  it('list: one entry per signed-in device, the caller\'s own marked, no token hash', async () => {
    const tablet = await login('tablet');
    const list = await sessionsOf(tablet);
    expect(list.length).toBeGreaterThanOrEqual(2); // the laptop from the logout test, and this one
    expect(list.filter((s) => s.current).map((s) => s.userAgent)).toEqual(['tablet']);
    expect(JSON.stringify(list)).not.toMatch(/hash/i);
  });
  it('revoke one: that device gets 401 on its next request; an id of another user is 404', async () => {
    const keep = await login('keep');
    const drop = await login('drop');
    const target = (await sessionsOf(drop)).find((s) => s.current)!;
    await api().delete(`/v1/auth/sessions/${target.id}`).set(as(adminToken)).expect(404); // not the admin's session
    await api().delete(`/v1/auth/sessions/${target.id}`).set(as(keep)).expect(200);
    await api().get('/v1/auth/me').set(as(drop)).expect(401);
    await api().get('/v1/auth/me').set(as(keep)).expect(200);
    await api().delete(`/v1/auth/sessions/${target.id}`).set(as(keep)).expect(404); // already ended
    await api().delete('/v1/auth/sessions/not-a-uuid').set(as(keep)).expect(400);
  });
  it('revoke all others: only the caller stays signed in', async () => {
    const other = await login('other');
    userToken = await login('main');
    const res = await api().delete('/v1/auth/sessions').set(as(userToken)).expect(200);
    expect(res.body.data.revoked).toBeGreaterThanOrEqual(1);
    await api().get('/v1/auth/me').set(as(other)).expect(401);
    expect((await sessionsOf(userToken)).map((s) => s.current)).toEqual([true]);
  });
  it('at most maxPerUser devices at once: the 11th login signs out the device unused for longest', async () => {
    const max = app.get(ConfigService).get<number>('session.maxPerUser') as number;
    const created = await api().post('/v1/users').set(as(adminToken)).send({ email: 'many@example.com', password: PASSWORD, name: 'Many' }).expect(201);
    // Sessions are made in the database here, not by logging in: the login route is rate limited.
    await db.session.createMany({ data: Array.from({ length: max }, (_, i) => ({ userId: created.body.data.id, refreshTokenHash: `h${i}`, expiresAt: LATER, lastActiveAt: new Date(Date.now() - (i + 1) * 60_000) })) });
    await api().post('/v1/auth/login').send({ email: 'many@example.com', password: PASSWORD }).expect(200);
    expect(await db.session.count({ where: { userId: created.body.data.id, revokedAt: null } })).toBe(max);
    const oldest = await db.session.findFirst({ where: { userId: created.body.data.id }, orderBy: { lastActiveAt: 'asc' } });
    expect(oldest?.revokedAt).not.toBeNull();
  });
});

describe('users', () => {
  it('a plain user cannot list or create users', async () => {
    await api().get('/v1/users').set(as(userToken)).expect(403);
    await api().post('/v1/users').set(as(userToken)).send({ email: 'x@example.com', password: PASSWORD, name: 'X' }).expect(403);
  });
  it('an admin creates users; a duplicate email is 409', async () => {
    const res = await api().post('/v1/users').set(as(adminToken)).send({ email: 'second@example.com', password: PASSWORD, name: 'Second', role: 'ADMIN' }).expect(201);
    expect(res.body.data).toMatchObject({ email: 'second@example.com', role: 'ADMIN' });
    await api().post('/v1/users').set(as(adminToken)).send({ email: 'second@example.com', password: PASSWORD, name: 'Again' }).expect(409);
  });
  it('list: pages newest first with no repeats and no gaps, and filters by role', async () => {
    for (let i = 0; i < 4; i++) await api().post('/v1/users').set(as(adminToken)).send({ email: `p${i}@example.com`, password: PASSWORD, name: `P${i}` }).expect(201);
    const total = await db.user.count();
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const res: request.Response = await api().get('/v1/users').query({ limit: 2, ...(cursor ? { cursor } : {}) }).set(as(adminToken)).expect(200);
      expect(res.body.data.items.length).toBeLessThanOrEqual(2);
      seen.push(...res.body.data.items.map((u: { id: string }) => u.id));
      cursor = res.body.data.nextCursor;
    } while (cursor);
    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
    const newestFirst = await db.user.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true } });
    expect(seen).toEqual(newestFirst.map((u) => u.id));

    const admins = await api().get('/v1/users').query({ role: 'ADMIN' }).set(as(adminToken)).expect(200);
    expect(admins.body.data.items.every((u: { role: string }) => u.role === 'ADMIN')).toBe(true);
    await api().get('/v1/users').query({ limit: 1000 }).set(as(adminToken)).expect(400);
  });
  it('a user reads and renames themselves, but not others, and cannot change a role', async () => {
    await api().get(`/v1/users/${userId}`).set(as(userToken)).expect(200);
    await api().get(`/v1/users/${adminId}`).set(as(userToken)).expect(403);
    const renamed = await api().patch(`/v1/users/${userId}`).set(as(userToken)).send({ name: 'Renamed' }).expect(200);
    expect(renamed.body.data.name).toBe('Renamed');
    await api().patch(`/v1/users/${userId}`).set(as(userToken)).send({ role: 'ADMIN' }).expect(403);
  });
  it('an admin changes a role, but cannot demote or delete themselves', async () => {
    await api().get('/v1/users').set(as(userToken)).expect(403); // a USER, checked once so the role is cached
    const res = await api().patch(`/v1/users/${userId}`).set(as(adminToken)).send({ role: 'ADMIN' }).expect(200);
    expect(res.body.data.role).toBe('ADMIN');
    await api().get('/v1/users').set(as(userToken)).expect(200); // the same token: the new role works at once, no new login
    await api().patch(`/v1/users/${userId}`).set(as(adminToken)).send({ role: 'USER' }).expect(200);
    await api().get('/v1/users').set(as(userToken)).expect(403); // and taking it away works at once too
    await api().patch(`/v1/users/${adminId}`).set(as(adminToken)).send({ role: 'USER' }).expect(400);
    await api().delete(`/v1/users/${adminId}`).set(as(adminToken)).expect(400);
  });
  it('delete: 200 once, 404 the second time; a bad id is 400, an unknown id 404', async () => {
    const created = await api().post('/v1/users').set(as(adminToken)).send({ email: 'gone@example.com', password: PASSWORD, name: 'Gone' }).expect(201);
    await api().delete(`/v1/users/${created.body.data.id}`).set(as(adminToken)).expect(200);
    await api().delete(`/v1/users/${created.body.data.id}`).set(as(adminToken)).expect(404);
    await api().get('/v1/users/not-a-uuid').set(as(adminToken)).expect(400);
    await api().get('/v1/users/00000000-0000-4000-8000-00000000ffff').set(as(adminToken)).expect(404);
  });
});

describe('switching an account off and on', () => {
  let targetId: string;
  let token: string;
  let refreshToken: string;

  it('deactivate: every device of that user is refused at once, and login and refresh are refused too', async () => {
    const created = await api().post('/v1/users').set(as(adminToken)).send({ email: 'off@example.com', password: PASSWORD, name: 'Off' }).expect(201);
    targetId = created.body.data.id;
    expect(created.body.data.isActive).toBe(true);
    const login = await api().post('/v1/auth/login').send({ email: 'off@example.com', password: PASSWORD }).expect(200);
    ({ accessToken: token, refreshToken } = login.body.data);
    await api().get('/v1/auth/me').set(as(token)).expect(200); // cached as valid

    const res = await api().patch(`/v1/users/${targetId}`).set(as(adminToken)).send({ isActive: false }).expect(200);
    expect(res.body.data.isActive).toBe(false);
    await api().get('/v1/auth/me').set(as(token)).expect(401);
    await api().post('/v1/auth/refresh-token').send({ refreshToken }).expect(401);
    const again = await api().post('/v1/auth/login').send({ email: 'off@example.com', password: PASSWORD }).expect(401);
    expect(again.body.message).toBe('This account is deactivated');
  });
  it('reactivate: the user can sign in again, with a new login; the old tokens stay dead', async () => {
    await api().patch(`/v1/users/${targetId}`).set(as(adminToken)).send({ isActive: true }).expect(200);
    await api().get('/v1/auth/me').set(as(token)).expect(401);
    const login = await api().post('/v1/auth/login').send({ email: 'off@example.com', password: PASSWORD }).expect(200);
    await api().get('/v1/auth/me').set(as(login.body.data.accessToken)).expect(200);
  });
  it('only an admin can do it, and not to themselves', async () => {
    await api().patch(`/v1/users/${userId}`).set(as(userToken)).send({ isActive: false }).expect(403);
    await api().patch(`/v1/users/${adminId}`).set(as(adminToken)).send({ isActive: false }).expect(400);
    await api().patch(`/v1/users/${targetId}`).set(as(adminToken)).send({ isActive: 'false' }).expect(400); // text is not a boolean, and must never be read as "true"
  });
  it('a deleted user is refused at once as well', async () => {
    const signedIn = await device('off@example.com');
    await api().get('/v1/auth/me').set(as(signedIn)).expect(200);
    await api().delete(`/v1/users/${targetId}`).set(as(adminToken)).expect(200);
    await api().get('/v1/auth/me').set(as(signedIn)).expect(401);
  });
});

describe('audit fields (createdBy, updatedBy)', () => {
  const audit = (email: string) => db.user.findUniqueOrThrow({ where: { email }, select: { createdBy: true, updatedBy: true, createdAt: true, updatedAt: true } });

  it('a row made by an admin names that admin; a user who registers is their own creator', async () => {
    await api().post('/v1/users').set(as(adminToken)).send({ email: 'audited@example.com', password: PASSWORD, name: 'Audited' }).expect(201);
    expect(await audit('audited@example.com')).toMatchObject({ createdBy: 'admin@example.com', updatedBy: 'admin@example.com' });
    expect(await audit('user@example.com')).toMatchObject({ createdBy: 'user@example.com' });
  });
  it('an update changes updatedBy and updatedAt, and leaves createdBy and createdAt alone', async () => {
    const before = await audit('user@example.com');
    await api().patch(`/v1/users/${userId}`).set(as(adminToken)).send({ name: 'By Admin' }).expect(200);
    const after = await audit('user@example.com');
    expect(after).toMatchObject({ createdBy: 'user@example.com', updatedBy: 'admin@example.com', createdAt: before.createdAt });
    expect(after.updatedAt.getTime()).toBeGreaterThan(before.updatedAt.getTime());
  });
  it('the values can never come from the request body, and are not part of the answer', async () => {
    const res = await api().patch(`/v1/users/${userId}`).set(as(userToken)).send({ name: 'Me', createdBy: 'someone@else.com', updatedBy: 'someone@else.com' }).expect(400);
    expect(res.body.data.errors.join(' ')).toMatch(/createdBy should not exist.*updatedBy should not exist/s);
    await api().post('/v1/users').set(as(adminToken)).send({ email: 'x@example.com', password: PASSWORD, name: 'X', createdBy: 'someone@else.com' }).expect(400);
    const me = await api().get('/v1/auth/me').set(as(userToken)).expect(200);
    expect(me.body.data).not.toHaveProperty('createdBy');
  });
});

describe('idempotency (POST /v1/users)', () => {
  const body = (email: string) => ({ email, password: PASSWORD, name: 'Idem' });

  it('a repeat with the same Idempotency-Key returns the first answer and creates nothing new', async () => {
    const first = await api().post('/v1/users').set(as(adminToken)).set('Idempotency-Key', 'key-1').send(body('idem1@example.com')).expect(201);
    const repeat = await api().post('/v1/users').set(as(adminToken)).set('Idempotency-Key', 'key-1').send(body('idem1@example.com')).expect(201);
    expect(repeat.headers['idempotent-replayed']).toBe('true');
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(repeat.body.data.id).toBe(first.body.data.id);
    expect(await db.user.count({ where: { email: 'idem1@example.com' } })).toBe(1);
  });
  it('without the key, the same request again is an ordinary duplicate: 409', async () => {
    await api().post('/v1/users').set(as(adminToken)).send(body('idem1@example.com')).expect(409);
  });
  it('the same key with a different body is 422', async () => {
    const res = await api().post('/v1/users').set(as(adminToken)).set('Idempotency-Key', 'key-1').send(body('other@example.com')).expect(422);
    expect(res.body.status).toBe('fail');
  });
  it('a failed request is not remembered: after fixing the body the same key works', async () => {
    await api().post('/v1/users').set(as(adminToken)).set('Idempotency-Key', 'key-2').send({ email: 'bad' }).expect(400);
    await api().post('/v1/users').set(as(adminToken)).set('Idempotency-Key', 'key-2').send(body('idem2@example.com')).expect(201);
  });
  it('two identical requests at the same moment create exactly one user', async () => {
    const send = () => api().post('/v1/users').set(as(adminToken)).set('Idempotency-Key', 'key-3').send(body('idem3@example.com'));
    const statuses = (await Promise.all([send(), send()])).map((r) => r.status).sort();
    expect(await db.user.count({ where: { email: 'idem3@example.com' } })).toBe(1);
    expect(statuses[0]).toBe(201); // the other is 409 (still running) or 201 (replayed), never a second create
    expect([201, 409]).toContain(statuses[1]);
  });
});

// Last on purpose: it uses up the login limit for this address.
describe('rate limit', () => {
  it('login answers 429 with Retry-After once the limit is passed', async () => {
    let last = await api().post('/v1/auth/login').send({ email: 'admin@example.com', password: 'wrong-password' });
    for (let i = 0; i < loginLimit && last.status !== 429; i++) {
      expect(last.headers['x-ratelimit-limit']).toBe(String(loginLimit));
      last = await api().post('/v1/auth/login').send({ email: 'admin@example.com', password: 'wrong-password' });
    }
    expect(last.status).toBe(429);
    expect(Number(last.headers['retry-after'])).toBeGreaterThan(0);
    expect(last.body).toMatchObject({ statusCode: 429, status: 'fail' });
  });
});

describe('logs (setupApp installs the masking logger)', () => {
  it('every Logger(Name) line names its service and hides tokens and full emails', () => {
    const lines: string[] = [];
    const out = jest.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => (lines.push(String(chunk)), true));
    try {
      new Logger('ProbeService').log('reset link for amy@example.com: token=abc123secret');
    } finally {
      out.mockRestore();
    }
    const text = lines.join('');
    expect(text).toContain('[ProbeService]');
    expect(text).toContain('a***@example.com');
    expect(text).not.toContain('abc123secret');
    expect(text).not.toContain('amy@example.com');
  });
});
