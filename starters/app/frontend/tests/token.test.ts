import { clearTokens, getRefreshToken, getToken, setTokens } from '@/lib/token';

describe('token store', () => {
  it('is empty at first', () => {
    expect(getToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });
  it('keeps both tokens across reads and forgets both on clear', () => {
    setTokens({ accessToken: 'a', refreshToken: 'r' });
    expect(getToken()).toBe('a');
    expect(getRefreshToken()).toBe('r');
    clearTokens();
    expect(getToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });
});
