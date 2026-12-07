// End-to-end: real HTTP requests against the whole app (createApp, the same one production runs).
// These tests cover what unit specs cannot: routing, middleware order, the response shape.
import request from 'supertest';
import { createApp } from '../../src/app';
import constants from '../../src/common-libs/constants';

const config = constants();
config.log.level = 'error'; // keep the test output readable
const app = createApp(config);
const api = () => request(app);

describe('basics', () => {
  it('health answers in the standard shape, with a request id', async () => {
    const res = await api().get('/v1/health').expect(200);
    expect(res.body).toEqual({ statusCode: 200, status: 'success', message: 'Success', data: { status: 'up' } });
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('an unknown route is a 404 in the same shape', async () => {
    const res = await api().get('/v1/nope').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, status: 'fail', data: null });
  });

  it('broken JSON is a 400, a body over the limit a 413', async () => {
    const bad = await api().post('/v1/health').set('content-type', 'application/json').send('{"a":').expect(400);
    expect(bad.body.message).toBe('Body is not valid JSON');
    await api().post('/v1/health').send({ big: 'x'.repeat(200_000) }).expect(413);
  });
});

describe('rate limit on every route', () => {
  it('answers 429 with Retry-After after the limit, per address', async () => {
    const strict = constants();
    strict.log.level = 'error';
    strict.globalRateLimit.points = 2;
    const limited = createApp(strict);
    await request(limited).get('/v1/health').expect(200);
    await request(limited).get('/v1/health').expect(200);
    const res = await request(limited).get('/v1/health').expect(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});

// A new feature adds its own describe block here: happy path, 400, 401/403 if protected, 404,
// and, where two requests can collide, both sent at once with the outcome asserted.
