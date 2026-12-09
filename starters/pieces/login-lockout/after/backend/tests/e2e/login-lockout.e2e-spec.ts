// Lockout per account, with a real app and database: wrong passwords for one account lock that account
// (429, even for the right password) and no other.
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { setupApp } from 'common-libs/bootstrap';
import { hashPassword } from 'common-libs/utils/password';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

const db = new PrismaClient();
const PASSWORD = 'Password123!'; // awk-allow-secret: made-up password for users this test creates
const EMAILS = ['locked@example.com', 'other@example.com'];
let app: INestApplication;

beforeAll(async () => {
  await db.user.deleteMany({ where: { email: { in: EMAILS } } });
  for (const email of EMAILS) await db.user.create({ data: { email, name: email, passwordHash: await hashPassword(PASSWORD) } });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = await setupApp(moduleRef.createNestApplication()).init();
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: { in: EMAILS } } });
  await db.$disconnect();
  await app.close();
});

describe('login lockout (per account)', () => {
  it('5 wrong passwords lock that account: 429 even for the right password; another account still signs in', async () => {
    const login = (email: string, password: string) => request(app.getHttpServer()).post('/v1/auth/login').send({ email, password });
    for (let i = 0; i < 5; i++) await login('locked@example.com', 'wrong-password').expect(401);
    const refused = await login('locked@example.com', PASSWORD).expect(429);
    expect(refused.body).toMatchObject({ statusCode: 429, status: 'fail' });
    expect(refused.body.message).toMatch(/Try again in \d+ minutes/);
    await login('other@example.com', PASSWORD).expect(200);
  });
});
