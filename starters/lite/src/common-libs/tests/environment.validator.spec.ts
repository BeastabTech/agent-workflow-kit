import { checkEnvironment, validateEnvironment } from '../validation';

describe('environment check', () => {
  it('needs nothing to start, and has nothing to warn about', () => {
    expect(checkEnvironment({})).toEqual([]);
  });
  it('names a broken value', () => {
    expect(() => checkEnvironment({ APP_PORT: 'abc' })).toThrow(/APP_PORT must be a number/);
  });
  it('validateEnvironment hands the environment back for ConfigModule', () => {
    const env = { APP_PORT: '3000' };
    expect(validateEnvironment(env)).toBe(env);
  });
});
