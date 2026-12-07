import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios';
import { ApiClient, ApiError } from '@/lib/api-client';
import { getRefreshToken, getToken, setTokens } from '@/lib/token';

type Answer = { status: number; body: unknown };
const ok = (data: unknown, status = 200): Answer => ({ status, body: { statusCode: status, status: 'success', message: 'Success', data } });
const fail = (status: number, message: string, data: unknown = null): Answer => ({ status, body: { statusCode: status, status: 'fail', message, data } });
const user = { id: 'u1', email: 'a@example.org', name: 'A', role: 'USER', isActive: true, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };

// A fake network: records every request and answers what `route` says, in the backend's shape.
function clientWith(route: (config: InternalAxiosRequestConfig, call: number) => Answer) {
  const requests: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (config) => {
    requests.push(config);
    const answer = route(config, requests.length);
    return { data: answer.body, status: answer.status, statusText: '', headers: {}, config };
  };
  const onUnauthorized = vi.fn();
  return { client: new ApiClient({ baseURL: 'http://api.test/v1', adapter, onUnauthorized }), requests, onUnauthorized };
}

describe('ApiClient', () => {
  it('returns the data inside the response wrapper, not the wrapper', async () => {
    const { client } = clientWith(() => ok(user));
    expect(await client.me()).toEqual(user);
  });
  it('sends the access token as a Bearer header when there is one, and none when there is not', async () => {
    const { client, requests } = clientWith(() => ok(user));
    await client.me();
    expect(requests[0].headers.Authorization).toBeUndefined();
    setTokens({ accessToken: 'tok', refreshToken: 'ref' });
    await client.me();
    expect(requests[1].headers.Authorization).toBe('Bearer tok');
  });
  it('login posts the credentials and hands back tokens and user', async () => {
    const result = { accessToken: 'tok', refreshToken: 'ref', user };
    const { client, requests } = clientWith(() => ok(result));
    expect(await client.login({ email: 'a@example.org', password: 'pw' })).toEqual(result);
    expect(requests[0]).toMatchObject({ method: 'post', url: '/auth/login' });
    expect(JSON.parse(requests[0].data)).toEqual({ email: 'a@example.org', password: 'pw' });
  });
  it('listUsers sends limit, cursor and role as query parameters', async () => {
    const { client, requests } = clientWith(() => ok({ items: [user], nextCursor: null }));
    await client.listUsers({ limit: 2, cursor: 'c1', role: 'ADMIN' });
    expect(requests[0]).toMatchObject({ method: 'get', url: '/users', params: { limit: 2, cursor: 'c1', role: 'ADMIN' } });
  });
  it('createUser sends the idempotency key as a header when given one', async () => {
    const { client, requests } = clientWith(() => ok(user, 201));
    await client.createUser({ email: 'a@example.org', password: 'password1', name: 'A' }, 'key-1');
    await client.createUser({ email: 'a@example.org', password: 'password1', name: 'A' });
    expect(requests[0].headers['Idempotency-Key']).toBe('key-1');
    expect(requests[1].headers['Idempotency-Key']).toBeUndefined();
  });
  it('turns a failed answer into an ApiError with the backend message and field errors', async () => {
    const { client } = clientWith(() => fail(400, 'Validation failed', { errors: ['email must be an email'] }));
    const error = await client.createUser({ email: 'x', password: 'p', name: 'n' }).catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ statusCode: 400, message: 'Validation failed', errors: ['email must be an email'] });
  });

  describe('when the access token has expired', () => {
    it('gets a new pair with the refresh token, repeats the request, and the caller just gets the data', async () => {
      setTokens({ accessToken: 'old', refreshToken: 'ref1' });
      const { client, requests, onUnauthorized } = clientWith((config) => {
        if (config.url === '/auth/refresh-token') return ok({ accessToken: 'new', refreshToken: 'ref2', user });
        return config.headers.Authorization === 'Bearer new' ? ok(user) : fail(401, 'TokenExpiredError');
      });
      expect(await client.me()).toEqual(user);
      expect(requests.map((r) => r.url)).toEqual(['/auth/me', '/auth/refresh-token', '/auth/me']);
      expect(JSON.parse(requests[1].data)).toEqual({ refreshToken: 'ref1' });
      expect([getToken(), getRefreshToken()]).toEqual(['new', 'ref2']);
      expect(onUnauthorized).not.toHaveBeenCalled();
    });
    it('refreshes once even when several requests expire together', async () => {
      setTokens({ accessToken: 'old', refreshToken: 'ref1' });
      const { client, requests } = clientWith((config) => {
        if (config.url === '/auth/refresh-token') return ok({ accessToken: 'new', refreshToken: 'ref2', user });
        return config.headers.Authorization === 'Bearer new' ? ok(user) : fail(401, 'TokenExpiredError');
      });
      await Promise.all([client.me(), client.me(), client.me()]);
      expect(requests.filter((r) => r.url === '/auth/refresh-token')).toHaveLength(1);
    });
    it('ends the session when the refresh token is refused too', async () => {
      setTokens({ accessToken: 'old', refreshToken: 'bad' });
      const { client, onUnauthorized } = clientWith((config) => (config.url === '/auth/refresh-token' ? fail(401, 'Invalid refresh token. Sign in again.') : fail(401, 'TokenExpiredError')));
      await expect(client.me()).rejects.toMatchObject({ statusCode: 401 });
      expect([getToken(), getRefreshToken()]).toEqual([null, null]);
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });
  });

  it('on any other 401 forgets the tokens and tells the app, without trying to refresh', async () => {
    setTokens({ accessToken: 'forged', refreshToken: 'ref' });
    const { client, requests, onUnauthorized } = clientWith(() => fail(401, 'Unauthorized'));
    await expect(client.me()).rejects.toMatchObject({ statusCode: 401 });
    expect(requests).toHaveLength(1);
    expect(getToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
  it('a login ended on the server (signed out elsewhere, account switched off) ends it here too, with no refresh attempt', async () => {
    setTokens({ accessToken: 'tok', refreshToken: 'ref' });
    const { client, requests, onUnauthorized } = clientWith(() => fail(401, 'Session ended. Sign in again.'));
    await expect(client.listUsers()).rejects.toMatchObject({ statusCode: 401, message: 'Session ended. Sign in again.' });
    expect(requests.map((r) => r.url)).toEqual(['/users']); // refreshing would be pointless: that session is gone
    expect(getToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
  it('several requests refused together end the session once each, and none of them starts a refresh', async () => {
    setTokens({ accessToken: 'tok', refreshToken: 'ref' });
    const { client, requests } = clientWith(() => fail(401, 'Session ended. Sign in again.'));
    const results = await Promise.allSettled([client.me(), client.listUsers(), client.health()]);
    expect(results.every((r) => r.status === 'rejected')).toBe(true);
    expect(requests.some((r) => r.url === '/auth/refresh-token')).toBe(false);
    expect(getToken()).toBeNull();
  });
  it('sessions: list, sign out one device, sign out all others', async () => {
    const session = { id: 's1', userAgent: 'Firefox', ip: '127.0.0.1', createdAt: '2026-01-01T00:00:00.000Z', lastActiveAt: '2026-01-01T00:00:00.000Z', current: true };
    const { client, requests } = clientWith((config) => (config.method === 'get' ? ok([session]) : config.url === '/auth/sessions' ? ok({ revoked: 2 }) : ok(null)));
    expect(await client.listSessions()).toEqual([session]);
    await client.revokeSession('s2');
    expect(await client.revokeOtherSessions()).toEqual({ revoked: 2 });
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual(['get /auth/sessions', 'delete /auth/sessions/s2', 'delete /auth/sessions']);
  });
  it('gives a readable error when the server cannot be reached', async () => {
    const adapter: AxiosAdapter = async () => {
      throw new Error('Network Error');
    };
    const error = await new ApiClient({ baseURL: 'http://api.test/v1', adapter }).me().catch((e) => e);
    expect(error).toMatchObject({ statusCode: 0, message: expect.stringMatching(/reach the server/i) });
  });
});
