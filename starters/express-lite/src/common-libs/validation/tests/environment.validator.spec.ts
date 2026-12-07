import { checkEnvironment } from '../environment.validator';

describe('checkEnvironment', () => {
  it('accepts an empty environment: every value has a default', () => {
    expect(checkEnvironment({})).toEqual([]);
  });

  it('names every broken value in one error', () => {
    expect(() => checkEnvironment({ APP_PORT: 'abc', GLOBAL_RATE_LIMIT_PER_MIN: '-1', LOG_LEVEL: 'loud' })).toThrow(
      /APP_PORT must be a whole number; GLOBAL_RATE_LIMIT_PER_MIN must be a whole number; LOG_LEVEL must be one of/,
    );
  });

  it('warns, without stopping, when production has no browser origin', () => {
    expect(checkEnvironment({ NODE_ENV: 'production' })).toEqual([expect.stringMatching(/CORS_WHITELIST/)]);
  });
});
