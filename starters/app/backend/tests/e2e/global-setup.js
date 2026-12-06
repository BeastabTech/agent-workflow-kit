// Runs once before all e2e tests: create the test database if needed and bring it up to date.
const { execSync } = require('child_process');
const path = require('path');

module.exports = async () => {
  require('dotenv').config({ path: path.resolve(__dirname, '..', '..', '.env') });
  if (!process.env.TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set. Copy backend/.env.example to backend/.env.');
  execSync('npx prisma migrate deploy', {
    cwd: path.resolve(__dirname, '..', '..'),
    env: { ...process.env, DATABASE_URL: process.env.TEST_DATABASE_URL },
    stdio: 'pipe',
  });
};
