// Where the two login tokens are kept. One file, so changing the storage later (for example to
// cookies set by the backend) means changing only this.
//
// accessToken: short-lived, sent with every request.
// refreshToken: long-lived, sent only to auth/refresh-token to get a new pair.
//
// localStorage is simple and survives a reload. Its weakness: any script running on the page can
// read it, so an XSS bug would expose the tokens. Fine for a starter and internal tools; for a
// public product move to httpOnly cookies.
const ACCESS = 'accessToken';
const REFRESH = 'refreshToken';

const store = (): Storage | null => (typeof window === 'undefined' ? null : window.localStorage); // no storage during server rendering

export const getToken = (): string | null => store()?.getItem(ACCESS) ?? null;
export const getRefreshToken = (): string | null => store()?.getItem(REFRESH) ?? null;

export function setTokens(tokens: { accessToken: string; refreshToken: string }): void {
  store()?.setItem(ACCESS, tokens.accessToken);
  store()?.setItem(REFRESH, tokens.refreshToken);
}

export function clearTokens(): void {
  store()?.removeItem(ACCESS);
  store()?.removeItem(REFRESH);
}
