// End-to-end: real HTTP requests against the whole app and a real Postgres.
// These tests cover what unit specs cannot: routing, guards in order, validation, the response shape.
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { setupApp } from 'common-libs/bootstrap';
import { hashPassword } from 'common-libs/utils/password';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

const db = new PrismaClient();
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
  it('any other route answers 401 without a token, in the same shape', async () => {
    const res = await api().get('/v1/users').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, status: 'fail', data: null });
  });
  it('the API description is served for the frontend type generator', async () => {
    const res = await api().get('/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(expect.arrayContaining(['/v1/auth/login', '/v1/auth/refresh-token', '/v1/users', '/v1/users/{id}']));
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
    // The admin account on purpose: a login replaces that user's refresh token, and the refresh test below needs the user's.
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
    const expired = await new JwtService().signAsync({ sub: userId, email: 'user@example.com', role: 'USER' }, { secret: config.get<string>('jwt.accessTokenSecret'), expiresIn: '-1s' });
    const res = await api().get('/v1/auth/me').set(as(expired)).expect(401);
    expect(res.body.message).toBe('TokenExpiredError');
  });
  it('refresh-token: gives a working new pair; the old refresh token then fails and signs the user out', async () => {
    const fresh = await api().post('/v1/auth/refresh-token').send({ refreshToken: userRefreshToken }).expect(200);
    await api().get('/v1/auth/me').set(as(fresh.body.data.accessToken)).expect(200);
    await api().post('/v1/auth/refresh-token').send({ refreshToken: userRefreshToken }).expect(401); // reuse
    await api().post('/v1/auth/refresh-token').send({ refreshToken: fresh.body.data.refreshToken }).expect(401); // signed out by the reuse
  });
  it('logout: needs a token, and ends the refresh token', async () => {
    await api().post('/v1/auth/logout').expect(401);
    const login = await api().post('/v1/auth/login').send({ email: 'user@example.com', password: PASSWORD }).expect(200);
    userToken = login.body.data.accessToken;
    await api().post('/v1/auth/logout').set(as(userToken)).expect(200);
    await api().post('/v1/auth/refresh-token').send({ refreshToken: login.body.data.refreshToken }).expect(401);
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
    const res = await api().patch(`/v1/users/${userId}`).set(as(adminToken)).send({ role: 'ADMIN' }).expect(200);
    expect(res.body.data.role).toBe('ADMIN');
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
