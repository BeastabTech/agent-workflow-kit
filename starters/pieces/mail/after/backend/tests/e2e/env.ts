// Runs before every e2e test file, before the app is imported.
// The tests use their own database (TEST_DATABASE_URL) and wipe it, so development data is safe.
import 'dotenv/config';

if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set. Copy backend/.env.example to backend/.env.');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
// The app under test counts rate limits in memory, so each run starts from zero.
// The real Redis is still tested, directly, in redis.e2e-spec.ts.
process.env.REAL_REDIS_URL = process.env.REDIS_URL ?? '';
process.env.REDIS_URL = '';
process.env.DEV_MASTER_PASSWORD = '157878';
// The tests send hundreds of requests from one address; global-rate-limit.e2e-spec.ts turns the limit on for itself.
process.env.GLOBAL_RATE_LIMIT_PER_MIN = '0';
// No mail worker in tests: a test sends due mails itself with MailWorker.runOnce(), into its own folder.
process.env.MAIL_POLL_MS = '0';
process.env.MAIL_DIR = '.mail-test';
