// The limit per address on every route, and TRUST_PROXY_HOPS, with a real app over HTTP.
// Settings are read when the app is built, so each case sets the environment first.
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { setupApp } from 'common-libs/bootstrap';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

async function appWith(env: Record<string, string>): Promise<INestApplication> {
  Object.assign(process.env, env);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  return setupApp(moduleRef.createNestApplication()).init();
}

describe('global rate limit', () => {
  let app: INestApplication;
  afterEach(() => app?.close());

  it('behind one proxy: counts each caller by its forwarded address, 429 with Retry-After past the limit', async () => {
    app = await appWith({ GLOBAL_RATE_LIMIT_PER_MIN: '3', TRUST_PROXY_HOPS: '1' });
    const from = (ip: string) => request(app.getHttpServer()).get('/v1/health/live').set('X-Forwarded-For', ip);
    for (let i = 0; i < 3; i++) await from('203.0.113.1').expect(200);
    const refused = await from('203.0.113.1').expect(429);
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
    expect(refused.body).toMatchObject({ statusCode: 429, status: 'fail' });
    await from('203.0.113.2').expect(200); // another caller behind the same proxy has its own counter
  });

  it('without a proxy setting, a client cannot pick its own address with X-Forwarded-For', async () => {
    app = await appWith({ GLOBAL_RATE_LIMIT_PER_MIN: '2', TRUST_PROXY_HOPS: '0' });
    const send = (ip: string) => request(app.getHttpServer()).get('/v1/health/live').set('X-Forwarded-For', ip);
    await send('198.51.100.1').expect(200);
    await send('198.51.100.2').expect(200);
    await send('198.51.100.3').expect(429); // all three are one connection address
  });

  it('0 turns it off, for load tests', async () => {
    app = await appWith({ GLOBAL_RATE_LIMIT_PER_MIN: '0', TRUST_PROXY_HOPS: '0' });
    for (let i = 0; i < 20; i++) await request(app.getHttpServer()).get('/v1/health/live').expect(200);
  });
});
