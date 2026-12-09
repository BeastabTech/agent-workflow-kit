/**
 * What must never reach a log line: login tokens, secrets, full email addresses. AppLogger runs
 * every message and value through here, so a service cannot forget to mask.
 * The secret-key rule is the same as the Express starters' logger.
 */
export const REDACTED = '[REDACTED]';

// A value under one of these keys is a credential, at any depth and in any case: token, refreshToken, Authorization.
const SECRET_KEY = /token|password|passwd|secret|authorization|cookie|api[-_]?key/i;
// An email anywhere in text: bob@example.com -> b***@example.com (enough to trace a request, not enough to read it).
const EMAIL_IN_TEXT = /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
// "token=abc", "token: abc", "access_token=abc" in a message or a logged URL.
const TOKEN_IN_TEXT = /(token["']?\s*[=:]\s*["']?)[^&\s,;"']+/gi;
const BEARER_IN_TEXT = /(Bearer\s+)[A-Za-z0-9._~+/=-]+/g;

export function maskEmail(email: string): string {
  const match = /^([^@\s])[^@\s]*@([^@\s]+)$/.exec(email);
  return match ? `${match[1]}***@${match[2]}` : REDACTED;
}

export function maskText(text: string): string {
  return text.replace(TOKEN_IN_TEXT, `$1${REDACTED}`).replace(BEARER_IN_TEXT, `$1${REDACTED}`).replace(EMAIL_IN_TEXT, '$1***@$2');
}

/** A masked copy of any value: text masked, secret keys redacted at any depth. The input is not changed. */
export function maskData(value: unknown, seen = new WeakSet<object>()): unknown {
  if (typeof value === 'string') return maskText(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return { name: value.name, message: maskText(value.message) };
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((item) => maskData(item, seen));
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, SECRET_KEY.test(key) ? REDACTED : maskData(item, seen)]));
}
