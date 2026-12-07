import express from 'express';
import request from 'supertest';
import { badRequest, errorHandler, ok } from '../../api-response';
import constants from '../../constants';
import { createLogger } from '../../logger';
import { KvService } from '../../redis';
import { idempotent } from '../idempotent.middleware';

/** One POST route behind idempotent(); `runs` counts how often the handler really ran. */
function setup(handlerDelayMs = 0) {
  const kv = new KvService('');
  const state = { runs: 0 };
  const app = express();
  app.use(express.json());
  app.post('/things', idempotent(kv, constants().idempotency), async (req, res) => {
    state.runs += 1;
    if (handlerDelayMs) await new Promise((r) => setTimeout(r, handlerDelayMs));
    if (!req.body.name) throw badRequest('name is required');
    ok(res, { id: state.runs, name: req.body.name }, { statusCode: 201 });
  });
  app.use(errorHandler(createLogger('Test', 'error'), true));
  const post = (key: string | null, body: object) => {
    const r = request(app).post('/things').send(body);
    return key ? r.set('Idempotency-Key', key) : r;
  };
  return { post, state };
}

describe('idempotent()', () => {
  it('a repeat with the same key gets the first answer, marked as replayed, and the handler runs once', async () => {
    const { post, state } = setup();
    const first = await post('k1', { name: 'a' }).expect(201);
    const repeat = await post('k1', { name: 'a' }).expect(201);
    expect(repeat.body).toEqual(first.body);
    expect(repeat.headers['idempotent-replayed']).toBe('true');
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    expect(state.runs).toBe(1);
  });
  it('without the header nothing is remembered', async () => {
    const { post, state } = setup();
    await post(null, { name: 'a' }).expect(201);
    await post(null, { name: 'a' }).expect(201);
    expect(state.runs).toBe(2);
  });
  it('the same key with another body is 422', async () => {
    const { post } = setup();
    await post('k1', { name: 'a' }).expect(201);
    await post('k1', { name: 'b' }).expect(422);
  });
  it('a failed request is forgotten: after fixing the body the same key works (not 422)', async () => {
    const { post, state } = setup();
    await post('k2', {}).expect(400);
    await post('k2', { name: 'a' }).expect(201);
    expect(state.runs).toBe(2);
  });
  it('a repeat while the first is still running is 409', async () => {
    const { post, state } = setup(100);
    const [a, b] = await Promise.all([post('k3', { name: 'a' }), post('k3', { name: 'a' })]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(state.runs).toBe(1);
  });
});
