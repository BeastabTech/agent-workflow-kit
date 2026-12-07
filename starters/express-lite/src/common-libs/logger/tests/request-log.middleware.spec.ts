import express from 'express';
import request from 'supertest';
import { createLogger } from '../logger';
import { requestLog } from '../request-log.middleware';

const appWith = (lines: string[]) => {
  const app = express();
  app.use(requestLog(createLogger('Http', 'debug', (l) => lines.push(l))));
  app.get('/ok', (_req, res) => void res.json({ ok: true }));
  return app;
};

describe('requestLog', () => {
  it('answers with a new request id and logs one line per request, without the query string', async () => {
    const lines: string[] = [];
    const res = await request(appWith(lines)).get('/ok?token=abc');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/INFO  \[Http\] GET \/ok 200 [\d.]+ms/);
    expect(lines[0]).not.toContain('abc');
    expect(lines[0]).toContain(res.headers['x-request-id']);
  });

  it('keeps a plain id from the caller, replaces one that could forge log lines', async () => {
    const lines: string[] = [];
    expect((await request(appWith(lines)).get('/ok').set('x-request-id', 'abc-123')).headers['x-request-id']).toBe('abc-123');
    expect((await request(appWith(lines)).get('/ok').set('x-request-id', 'x INFO [Auth] fake')).headers['x-request-id']).not.toContain('fake');
    expect((await request(appWith(lines)).get('/ok').set('x-request-id', 'a'.repeat(65))).headers['x-request-id']).toHaveLength(36);
  });

  it('a 404 is logged as a warning', async () => {
    const lines: string[] = [];
    await request(appWith(lines)).get('/missing');
    expect(lines[0]).toMatch(/WARN  \[Http\] GET \/missing 404/);
  });
});
