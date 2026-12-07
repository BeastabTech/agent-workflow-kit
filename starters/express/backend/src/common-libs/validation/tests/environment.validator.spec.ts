import { checkEnvironment } from '../environment.validator';

// Made-up values, long enough to pass: these are not secrets.
const valid = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_TOKEN_SECRET: 'a'.repeat(16), JWT_REFRESH_TOKEN_SECRET: 'b'.repeat(16), REDIS_URL: 'redis://x' };

describe('checkEnvironment', () => {
  it('accepts a complete setup with no warning', () => {
    expect(checkEnvironment(valid)).toEqual([]);
  });

  it('names every problem in one error', () => {
    expect(() => checkEnvironment({ JWT_ACCESS_TOKEN_SECRET: 'short', APP_PORT: 'abc', LOG_LEVEL: 'loud' })).toThrow(
      /DATABASE_URL is missing.*JWT_ACCESS_TOKEN_SECRET.*JWT_REFRESH_TOKEN_SECRET.*APP_PORT.*LOG_LEVEL/,
    );
  });

  it('refuses the same secret for both tokens', () => {
    expect(() => checkEnvironment({ ...valid, JWT_REFRESH_TOKEN_SECRET: valid.JWT_ACCESS_TOKEN_SECRET })).toThrow(/must be different/);
  });

  it('refuses the development master password in production, allows it elsewhere', () => {
    expect(() => checkEnvironment({ ...valid, NODE_ENV: 'production', DEV_MASTER_PASSWORD: 'x', CORS_WHITELIST: 'http://a' })).toThrow(/DEV_MASTER_PASSWORD/);
    expect(checkEnvironment({ ...valid, DEV_MASTER_PASSWORD: 'x' })).toEqual([]);
  });

  it('refuses numbers that are not whole, accepts 0', () => {
    expect(() => checkEnvironment({ ...valid, GLOBAL_RATE_LIMIT_PER_MIN: '1.5' })).toThrow(/GLOBAL_RATE_LIMIT_PER_MIN/);
    expect(() => checkEnvironment({ ...valid, SESSION_CACHE_TTL_SEC: '0' })).toThrow(/SESSION_CACHE_TTL_SEC/);
    expect(checkEnvironment({ ...valid, GLOBAL_RATE_LIMIT_PER_MIN: '0', TRUST_PROXY_HOPS: '0' })).toEqual([]);
  });

  it('warns, without stopping, when Redis is off', () => {
    expect(checkEnvironment({ ...valid, REDIS_URL: '' })).toEqual([expect.stringMatching(/REDIS_URL is empty/)]);
  });
});
