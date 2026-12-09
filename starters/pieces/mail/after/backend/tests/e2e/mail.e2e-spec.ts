// The mail outbox with a real database: a queued mail is sent once by the worker, as a file in MAIL_DIR.
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { setupApp } from 'common-libs/bootstrap';
import { MailService, MailWorker } from 'common-libs/mail';
import { existsSync, readdirSync, readFileSync, rmSync } from 'fs';
import { join } from 'path';
import { AppModule } from '../../src/app.module';

const DIR = process.env.MAIL_DIR as string;
let app: INestApplication;

beforeAll(async () => {
  rmSync(DIR, { recursive: true, force: true });
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = await setupApp(moduleRef.createNestApplication()).init();
});

afterAll(() => app.close());

it('a queued mail is sent once by the worker', async () => {
  await app.get(MailService).enqueue({ to: 'outbox@example.com', subject: 'Outbox test', body: 'Hello from the outbox' });
  const worker = app.get(MailWorker);
  expect(await worker.runOnce()).toBeGreaterThanOrEqual(1);
  expect(await worker.runOnce()).toBe(0);
  const files = existsSync(DIR) ? readdirSync(DIR).map((f) => readFileSync(join(DIR, f), 'utf8')) : [];
  expect(files.filter((f) => f.includes('Subject: Outbox test'))).toHaveLength(1);
});
