import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../api-response';
import { createLogger } from '../../logger';
import { KvService } from '../kv.service';
import { countHit, globalRateLimit, rateLimit } from '../rate-limit';

/** A tiny app with one route behind `mw`, and the real error handler, so a 429 has the real shape. */
function appWith(mw: express.RequestHandler, userId?: string) {
  const app = express();
  app.use((req, _res, next) => {
    if (userId) req.user = { userId, email: 'a@example.org', roles: [], sessionId: 's1' };
    next();
  });
  app.get('/', mw, (_req, res) => res.json({ ok: true }));
  app.use(errorHandler(createLogger('Test', 'error'), true));
  return app;
}

describe('countHit', () => {
  it('allows up to the limit in one window, then refuses with the seconds left', async () => {
    let now = 0;
    const kv = new KvService('', { now: () => now });
    const limit = { points: 2, windowSec: 60 };
    expect(await countHit(kv, 'k', limit)).toEqual({ allowed: true, remaining: 1, retryAfterSec: 60 });
    expect((await countHit(kv, 'k', limit)).allowed).toBe(true);
    now = 30_500;
    expect(await countHit(kv, 'k', limit)).toEqual({ allowed: false, remaining: 0, retryAfterSec: 30 });
    now = 60_000;
    expect((await countHit(kv, 'k', limit)).allowed).toBe(true); // a new window
  });
});

describe('globalRateLimit', () => {
  it('429 with Retry-After in the standard shape once one address passes the limit', async () => {
    const app = appWith(globalRateLimit(new KvService(''), { points: 1, windowSec: 60 }));
    await request(app).get('/').expect(200);
    const res = await request(app).get('/').expect(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.body).toMatchObject({ statusCode: 429, status: 'fail', data: null });
  });
  it('0 points turns it off', async () => {
    const app = appWith(globalRateLimit(new KvService(''), { points: 0, windowSec: 60 }));
    for (let i = 0; i < 5; i++) await request(app).get('/').expect(200);
  });
});

describe('rateLimit (one route)', () => {
  it('sends the X-RateLimit headers, then 429', async () => {
    const app = appWith(rateLimit(new KvService(''), 'login', { points: 2, windowSec: 60 }));
    const first = await request(app).get('/').expect(200);
    expect(first.headers).toMatchObject({ 'x-ratelimit-limit': '2', 'x-ratelimit-remaining': '1' });
    await request(app).get('/').expect(200);
    await request(app).get('/').expect(429);
  });
  it('counts a signed-in user apart from the address', async () => {
    const kv = new KvService('');
    const rule = rateLimit(kv, 'r', { points: 1, windowSec: 60 });
    await request(appWith(rule, 'u1')).get('/').expect(200);
    await request(appWith(rule, 'u2')).get('/').expect(200); // same address, another user
    await request(appWith(rule, 'u1')).get('/').expect(429);
  });
});
