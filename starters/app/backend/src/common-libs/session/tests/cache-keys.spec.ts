import { cacheKeys } from '..';

describe('cacheKeys', () => {
  it('every key carries the id of the one user or session it belongs to', () => {
    expect(cacheKeys.authUser('u1')).toBe('auth:user:u1');
    expect(cacheKeys.authSession('s1')).toBe('auth:session:s1');
  });
  it('two kinds of key never collide, even for the same id', () => {
    const keys = [cacheKeys.authUser('x'), cacheKeys.authSession('x')];
    expect(new Set(keys).size).toBe(keys.length);
  });
});
