import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../api-response';
import constants from '../../constants';
import { createLogger } from '../../logger';
import { fakeDb } from '../../session/tests/fake-db';
import { UserRole } from '../../user-roles';
import { createAuth, SESSION_ENDED, TOKEN_EXPIRED } from '../auth.middleware';
import { TokenService } from '../token.service';

// Made-up secrets for this spec only.
const settings = { ...constants().jwt, accessTokenSecret: 'spec-access-secret-0001', refreshTokenSecret: 'spec-refresh-secret-002' };

async function setup() {
  const db = fakeDb();
  await db.user.create({ data: { id: 'u1', email: 'a@example.org', role: 'USER' } });
  await db.sessionService.create({ id: 's1', userId: 'u1', refreshTokenHash: 'h' });
  const tokens = new TokenService(settings);
  const auth = createAuth(tokens, db.sessionService);
  const app = express();
  app.get('/any', auth(), (req, res) => res.json(req.user));
  app.get('/admin', auth(UserRole.ADMIN), (_req, res) => res.json({ ok: true }));
  app.use(errorHandler(createLogger('Test', 'error'), true));
  const token = tokens.signAccess({ sub: 'u1', email: 'old@example.org', role: UserRole.ADMIN, sid: 's1' });
  return { app, tokens, token, db };
}

describe('auth()', () => {
  it('sets req.user with the email and role from the database, not from the token', async () => {
    const { app, token } = await setup();
    const res = await request(app).get('/any').set('Authorization', `Bearer ${token}`).expect(200);
    expect(res.body).toEqual({ userId: 'u1', email: 'a@example.org', roles: ['USER'], sessionId: 's1' });
  });
  it('401 without a token, with another scheme, with a forged one, and with a refresh token', async () => {
    const { app, token, tokens } = await setup();
    await request(app).get('/any').expect(401);
    await request(app).get('/any').set('Authorization', `Basic ${token}`).expect(401);
    await request(app).get('/any').set('Authorization', `Bearer ${token.slice(0, -3)}abc`).expect(401);
    const refresh = tokens.signRefresh({ sub: 'u1', sid: 's1', jti: 'j' });
    await request(app).get('/any').set('Authorization', `Bearer ${refresh}`).expect(401);
  });
  it('an expired token says TokenExpiredError: the cue to refresh', async () => {
    const { app } = await setup();
    const expired = new TokenService({ ...settings, accessTokenExpiry: '-1s' }).signAccess({ sub: 'u1', email: 'a@example.org', role: UserRole.USER, sid: 's1' });
    const res = await request(app).get('/any').set('Authorization', `Bearer ${expired}`).expect(401);
    expect(res.body.message).toBe(TOKEN_EXPIRED);
  });
  it('a valid token for a session that was signed out is refused', async () => {
    const { app, token, db } = await setup();
    await db.sessionService.revoke('u1', 's1');
    const res = await request(app).get('/any').set('Authorization', `Bearer ${token}`).expect(401);
    expect(res.body.message).toBe(SESSION_ENDED);
  });
  it('403 when the route names a role the caller does not have (the token said ADMIN, the database says USER)', async () => {
    const { app, token } = await setup();
    await request(app).get('/admin').set('Authorization', `Bearer ${token}`).expect(403);
  });
});
