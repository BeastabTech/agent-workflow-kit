// The absolute end of a login (session.absoluteDays), with a real app and database: past it, neither
// the access token nor the refresh token works, however recently the session was used.
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { setupApp } from 'common-libs/bootstrap';
import { KvService } from 'common-libs/redis';
import { cacheKeys } from 'common-libs/session';
import { hashPassword } from 'common-libs/utils/password';
import { createHash, randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

const db = new PrismaClient();
let app: INestApplication;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = await setupApp(moduleRef.createNestApplication()).init();
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: 'limit@example.com' } });
  await db.$disconnect();
  await app.close();
});

describe('session limit (30-day sliding refresh, absolute end)', () => {
  it('past its absolute end a session is refused for the access token and the refresh token', async () => {
    await db.user.deleteMany({ where: { email: 'limit@example.com' } });
    const user = await db.user.create({ data: { email: 'limit@example.com', name: 'Limit', passwordHash: await hashPassword('Password123!') } }); // awk-allow-secret: made-up test password
    const config = app.get(ConfigService);
    const jwt = app.get(JwtService, { strict: false });
    const sid = randomUUID();
    const refreshToken = await jwt.signAsync({ sub: user.id, sid, jti: randomUUID() }, { secret: config.get<string>('jwt.refreshTokenSecret'), expiresIn: '30d' });
    const accessToken = await jwt.signAsync({ sub: user.id, email: user.email, role: user.role, sid });
    const hash = createHash('sha256').update(refreshToken).digest('hex');
    await db.session.create({ data: { id: sid, userId: user.id, refreshTokenHash: hash, expiresAt: new Date(Date.now() + 60_000) } });
    const api = () => request(app.getHttpServer());

    // Before its end the same tokens work: the 401s below are the limit and nothing else.
    await api().get('/v1/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(200);

    await db.session.update({ where: { id: sid }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await app.get(KvService).del(cacheKeys.authSession(sid)); // the 200 above cached "valid" for session.cacheTtlMs
    await api().get('/v1/auth/me').set('Authorization', `Bearer ${accessToken}`).expect(401);
    await api().post('/v1/auth/refresh-token').send({ refreshToken }).expect(401);
  });
});
