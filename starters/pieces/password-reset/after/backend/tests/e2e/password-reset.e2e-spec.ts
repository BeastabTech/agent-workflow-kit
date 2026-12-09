// Forgot / reset password with a real app, database and mail outbox (mails are files in MAIL_DIR).
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { setupApp } from 'common-libs/bootstrap';
import { MailWorker } from 'common-libs/mail';
import { hashPassword } from 'common-libs/utils/password';
import { existsSync, readdirSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import request from 'supertest';
import { AppModule } from '../../src/app.module';

const db = new PrismaClient();
const DIR = process.env.MAIL_DIR as string;
const EMAIL = 'reset@example.com';
const OLD = 'OldPassword123!'; // awk-allow-secret: made-up passwords for a user this test creates
const NEW = 'NewPassword456!'; // awk-allow-secret
let app: INestApplication;
const api = () => request(app.getHttpServer());

/** Sends queued mails, then returns every mail to `to`, oldest first. */
async function mailsTo(to: string): Promise<string[]> {
  await app.get(MailWorker).runOnce();
  if (!existsSync(DIR)) return [];
  return readdirSync(DIR).sort().map((f) => readFileSync(join(DIR, f), 'utf8')).filter((m) => m.includes(`To: ${to}\n`));
}

beforeAll(async () => {
  rmSync(DIR, { recursive: true, force: true });
  await db.user.deleteMany({ where: { email: EMAIL } });
  await db.user.create({ data: { email: EMAIL, name: 'Reset', passwordHash: await hashPassword(OLD) } });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = await setupApp(moduleRef.createNestApplication()).init();
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: EMAIL } });
  await db.$disconnect();
  await app.close();
});

describe('password reset', () => {
  it('forgot answers the same for an unknown email, and mails nothing', async () => {
    const known = await api().post('/v1/auth/password/forgot').send({ email: 'nobody-here@example.com' }).expect(200);
    expect(known.body.data).toEqual({ message: 'If an account exists for this email, a reset link is on its way.' });
    expect(await mailsTo('nobody-here@example.com')).toHaveLength(0);
  });

  it('the link resets the password once, signs out every device, and mails a notice', async () => {
    const login = await api().post('/v1/auth/login').send({ email: EMAIL, password: OLD }).expect(200);
    const oldAccess = login.body.data.accessToken;

    const answer = await api().post('/v1/auth/password/forgot').send({ email: EMAIL.toUpperCase() }).expect(200);
    expect(answer.body.data.message).toMatch(/If an account exists/);
    const [mail] = await mailsTo(EMAIL);
    const token = /token=([A-Za-z0-9_-]+)/.exec(mail)![1];

    await api().post('/v1/auth/password/reset').send({ token, newPassword: NEW }).expect(200);
    await api().post('/v1/auth/password/reset').send({ token, newPassword: 'Another789!' }).expect(400); // once only

    await api().get('/v1/auth/me').set('Authorization', `Bearer ${oldAccess}`).expect(401); // signed out
    await api().post('/v1/auth/login').send({ email: EMAIL, password: OLD }).expect(401);
    await api().post('/v1/auth/login').send({ email: EMAIL, password: NEW }).expect(200);
    const mails = await mailsTo(EMAIL);
    expect(mails[mails.length - 1]).toMatch(/Subject: Your password was changed/);
  });

  it('a made-up token is refused; past 5 forgot/reset requests a minute from one address, 429', async () => {
    // Requests so far from this address: 4 (above). The rule passwordReset allows 5 a minute.
    await api().post('/v1/auth/password/reset').send({ token: 'x'.repeat(43), newPassword: NEW }).expect(400);
    await api().post('/v1/auth/password/forgot').send({ email: EMAIL }).expect(429);
  });
});
