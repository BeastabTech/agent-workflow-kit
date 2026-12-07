import { checkEnvironment, validateEnvironment } from '..';

describe('environment check', () => {
  const good = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_TOKEN_SECRET: 'access-secret-16-chars', JWT_REFRESH_TOKEN_SECRET: 'refresh-secret-16-chars' };

  it('passes with the required values and warns that Redis is off', () => {
    expect(checkEnvironment(good)).toEqual([expect.stringContaining('REDIS_URL')]);
  });
  it('has no warning when Redis is set', () => {
    expect(checkEnvironment({ ...good, REDIS_URL: 'redis://localhost:6380' })).toEqual([]);
  });
  it('names every missing or weak value in one error', () => {
    expect(() => checkEnvironment({ JWT_ACCESS_TOKEN_SECRET: 'short' })).toThrow(/DATABASE_URL.*JWT_ACCESS_TOKEN_SECRET.*JWT_REFRESH_TOKEN_SECRET/s);
  });
  it('SESSION_CACHE_TTL_SEC: empty or a number above zero passes; text, zero and a negative number are named', () => {
    expect(() => checkEnvironment({ ...good, SESSION_CACHE_TTL_SEC: '' })).not.toThrow();
    expect(() => checkEnvironment({ ...good, SESSION_CACHE_TTL_SEC: '120' })).not.toThrow();
    for (const bad of ['soon', '0', '-5']) expect(() => checkEnvironment({ ...good, SESSION_CACHE_TTL_SEC: bad })).toThrow(/SESSION_CACHE_TTL_SEC must be a number of seconds above 0/);
  });
  it('GLOBAL_RATE_LIMIT_PER_MIN and TRUST_PROXY_HOPS: empty, 0 or a whole number pass; anything else is named', () => {
    for (const ok of ['', '0', '1', '300']) expect(() => checkEnvironment({ ...good, GLOBAL_RATE_LIMIT_PER_MIN: ok, TRUST_PROXY_HOPS: ok })).not.toThrow();
    for (const bad of ['off', '-1', '1.5']) {
      expect(() => checkEnvironment({ ...good, GLOBAL_RATE_LIMIT_PER_MIN: bad })).toThrow(/GLOBAL_RATE_LIMIT_PER_MIN must be a whole number/);
      expect(() => checkEnvironment({ ...good, TRUST_PROXY_HOPS: bad })).toThrow(/TRUST_PROXY_HOPS must be a whole number/);
    }
  });
  it('refuses the same secret for both tokens', () => {
    expect(() => checkEnvironment({ ...good, JWT_REFRESH_TOKEN_SECRET: good.JWT_ACCESS_TOKEN_SECRET })).toThrow(/must be different/);
  });
  it('refuses to start in production with the development master password set, and allows it elsewhere', () => {
    expect(() => checkEnvironment({ ...good, NODE_ENV: 'production', DEV_MASTER_PASSWORD: '157878' })).toThrow(/DEV_MASTER_PASSWORD/);
    expect(() => checkEnvironment({ ...good, NODE_ENV: 'development', DEV_MASTER_PASSWORD: '157878' })).not.toThrow();
  });
  it('validateEnvironment hands the environment back for ConfigModule', () => {
    const env = { ...good, REDIS_URL: 'redis://x' };
    expect(validateEnvironment(env)).toBe(env);
  });
});
