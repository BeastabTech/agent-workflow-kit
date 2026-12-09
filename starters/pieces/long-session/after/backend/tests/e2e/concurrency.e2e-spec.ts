// Many requests at the same moment, against the real app and a real Postgres.
// A test with one request after another cannot find a race: these send N at once and then check
// what must ALWAYS be true afterwards. How to write more of them, and how to fix what they find:
// docs/CONCURRENCY.md.
//
// A race does not show on every run. After a change to code that these cover, run the file a few
// times:  npx jest --config tests/e2e/jest-e2e.json tests/e2e/concurrency -i
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { setupApp } from 'common-libs/bootstrap';
import { hashPassword } from 'common-libs/utils/password';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

const db = new PrismaClient();
const PASSWORD = 'Password123!'; // awk-allow-secret: made-up password for users this test creates
let app: INestApplication;
let adminToken: string;

const api = () => request(app.getHttpServer());
const as = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Start `count` calls together and wait for all of them. `fn` gets the call's number, 0 to count - 1. */
const inParallel = <T>(count: number, fn: (i: number) => PromiseLike<T>): Promise<T[]> => Promise.all(Array.from({ length: count }, (_, i) => fn(i)));

async function newUser(name: string) {
  const user = await db.user.create({ data: { email: `${name}-${randomUUID()}@example.com`, name, role: 'USER', passwordHash: await hashPassword(PASSWORD) } });
  return user;
}
/** A signed-in device for the user: a session row and an access token that names it (no login call: that route is rate limited). */
async function signedIn(user: { id: string; email: string; role: string }): Promise<string> {
  const session = await db.session.create({ data: { userId: user.id, refreshTokenHash: randomUUID(), expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) } });
  return app.get(JwtService, { strict: false }).signAsync({ sub: user.id, email: user.email, role: user.role, sid: session.id });
}

beforeAll(async () => {
  await db.user.deleteMany();
  await db.user.create({ data: { email: 'admin@example.com', name: 'Admin', role: 'ADMIN', passwordHash: await hashPassword(PASSWORD) } });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = setupApp(moduleRef.createNestApplication());
  await app.init();
  adminToken = (await api().post('/v1/auth/login').send({ email: 'admin@example.com', password: PASSWORD }).expect(200)).body.data.accessToken;
});

afterAll(async () => {
  await app.close();
  await db.$disconnect();
});

describe('status updates on one user, many at once', () => {
  it('20 updates that switch the account on and off: none fails, and the result is one of the values sent', async () => {
    const user = await newUser('toggle');
    const results = await inParallel(20, (i) => api().patch(`/v1/users/${user.id}`).set(as(adminToken)).send({ isActive: i % 2 === 0 }));
    expect(results.map((r) => r.status)).toEqual(Array(20).fill(200));
    const row = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(typeof row.isActive).toBe('boolean');
    expect(row.updatedBy).toBe('admin@example.com');
  });
  it('whatever order they ran in: an account that ends switched off has no device that still works', async () => {
    const user = await newUser('ends-off');
    const token = await signedIn(user);
    await api().get('/v1/auth/me').set(as(token)).expect(200); // cached as valid before the storm
    await inParallel(20, (i) => api().patch(`/v1/users/${user.id}`).set(as(adminToken)).send({ isActive: i % 2 === 0 }));
    await api().patch(`/v1/users/${user.id}`).set(as(adminToken)).send({ isActive: false }).expect(200); // the last word
    await api().get('/v1/auth/me').set(as(token)).expect(401);
    expect(await db.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });
  it('a deactivation while that user is sending requests: once it has answered, every later request is 401', async () => {
    const user = await newUser('busy');
    const token = await signedIn(user);
    const me = () => api().get('/v1/auth/me').set(as(token));
    // The user's requests are already running when the admin's change arrives: some read the old
    // row just before it. None of them may leave "still valid" behind in the cache.
    const [, during] = await Promise.all([
      api().patch(`/v1/users/${user.id}`).set(as(adminToken)).send({ isActive: false }).expect(200),
      inParallel(20, () => me()),
    ]);
    during.forEach((r) => expect([200, 401]).toContain(r.status)); // before or after the change: both are correct
    const after = await inParallel(20, () => me());
    expect(after.map((r) => r.status)).toEqual(Array(20).fill(401));
  });
  it('a role change while that user is sending requests: once it has answered, every later request has the new role', async () => {
    const user = await newUser('promoted');
    const token = await signedIn(user);
    const list = () => api().get('/v1/users').query({ limit: 1 }).set(as(token));
    await list().expect(403);
    await Promise.all([api().patch(`/v1/users/${user.id}`).set(as(adminToken)).send({ role: 'ADMIN' }).expect(200), inParallel(20, () => list())]);
    const after = await inParallel(20, () => list());
    expect(after.map((r) => r.status)).toEqual(Array(20).fill(200));
  });
});

describe('the same refresh token, many at once', () => {
  it('20 requests with one refresh token: exactly one gets a new pair', async () => {
    const user = await newUser('refresher');
    const login = await api().post('/v1/auth/login').send({ email: user.email, password: PASSWORD }).expect(200);
    const results = await inParallel(20, () => api().post('/v1/auth/refresh-token').send({ refreshToken: login.body.data.refreshToken }));
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 401)).toHaveLength(19);
    // The 19 losers are, to the server, an old token being used again, so the user is signed out
    // everywhere (the rule in AuthService.refreshToken). A client must therefore send one refresh
    // at a time: the frontend's ApiClient does.
    expect(await db.session.count({ where: { userId: user.id, revokedAt: null } })).toBe(0);
  });
});

describe('two people edit the same user (lost update)', () => {
  // NOT IMPLEMENTED, on purpose: the starter keeps "last write wins" for a user's name, which is
  // fine for a field like that. This is the test to switch on when a field must not be overwritten
  // blindly (a balance, a stock count, a status with rules). docs/CONCURRENCY.md, "version column",
  // lists the four changes that make it pass.
  it.skip('the second save, made from data that is no longer current, is refused with 409', async () => {
    const user = await newUser('edited');
    const seenByBoth = (await api().get(`/v1/users/${user.id}`).set(as(adminToken)).expect(200)).body.data;
    await api().patch(`/v1/users/${user.id}`).set(as(adminToken)).send({ name: 'First', version: seenByBoth.version }).expect(200);
    await api().patch(`/v1/users/${user.id}`).set(as(adminToken)).send({ name: 'Second', version: seenByBoth.version }).expect(409);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).name).toBe('First');
  });
});
