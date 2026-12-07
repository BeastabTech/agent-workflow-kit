import express from 'express';
import request from 'supertest';
import { errorHandler } from '../../api-response/error-handler';
import { createLogger } from '../../logger/logger';
import { FixedWindowCounter } from '../fixed-window';
import { rateLimit, RateLimitRule } from '../rate-limit.middleware';

const appWith = (rule: RateLimitRule) => {
  const app = express();
  app.use(express.json());
  app.post('/login', rateLimit(rule, new FixedWindowCounter(() => 0)), (_req, res) => void res.json({ ok: true }));
  app.use(errorHandler(createLogger('Error', 'error', () => undefined), true));
  return app;
};

describe('rateLimit', () => {
  it('lets N through, then answers 429 with Retry-After in the standard shape', async () => {
    const app = appWith({ name: 'login', points: 2, windowSec: 60 });
    expect((await request(app).post('/login')).headers['ratelimit-remaining']).toBe('1');
    await request(app).post('/login').expect(200);
    const res = await request(app).post('/login').expect(429);
    expect(res.headers['retry-after']).toBe('60');
    expect(res.body).toEqual({ statusCode: 429, status: 'fail', message: expect.stringMatching(/^Too many requests\. Try again in \d+ seconds\.$/), data: null });
  });

  it('counts by the key the route chooses', async () => {
    const app = appWith({ name: 'login', points: 1, windowSec: 60, key: (req) => String(req.body?.email).toLowerCase() });
    await request(app).post('/login').send({ email: 'A@x.io' }).expect(200);
    await request(app).post('/login').send({ email: 'a@x.io' }).expect(429);
    await request(app).post('/login').send({ email: 'b@x.io' }).expect(200);
  });

  it('points 0 turns it off', async () => {
    const app = appWith({ name: 'login', points: 0, windowSec: 60 });
    for (let i = 0; i < 5; i++) await request(app).post('/login').expect(200);
  });
});
