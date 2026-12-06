// End-to-end: real HTTP requests against the whole app.
// These tests cover what unit specs cannot: routing, validation, the response shape, guards in order.
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { setupApp } from 'common-libs/bootstrap';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

let app: INestApplication;
const api = () => request(app.getHttpServer());

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = setupApp(moduleRef.createNestApplication()); // the same setup the real app uses
  await app.init();
});

afterAll(() => app.close());

describe('basics', () => {
  it('health answers in the standard shape', async () => {
    const res = await api().get('/v1/health').expect(200);
    expect(res.body).toEqual({ statusCode: 200, status: 'success', message: 'Success', data: { status: 'up' } });
  });
  it('an unknown route is a 404 in the same shape', async () => {
    const res = await api().get('/v1/nope').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, status: 'fail', data: null });
  });
  it('the API description is served', async () => {
    const res = await api().get('/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toContain('/v1/health');
  });
});

// A new feature adds its own describe block here: happy path, 400, 401/403 if protected, 404,
// and, where two requests can collide, both sent at once with the outcome asserted.
