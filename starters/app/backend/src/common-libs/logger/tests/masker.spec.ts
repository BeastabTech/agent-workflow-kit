import { maskData, maskEmail, maskText, REDACTED } from '../masker';

describe('maskEmail', () => {
  it('keeps the first letter and the domain', () => {
    expect(maskEmail('alice@example.com')).toBe('a***@example.com');
  });
  it('hides something that is not an email completely', () => {
    expect(maskEmail('not-an-email')).toBe(REDACTED);
  });
});

describe('maskText', () => {
  it('masks emails and token values inside free text', () => {
    expect(maskText('link for bob@example.com: token=AbC_123-x, next=/me')).toBe('link for b***@example.com: token=[REDACTED], next=/me');
  });
  it('masks a token in a logged URL', () => {
    expect(maskText('GET /v1/auth/reset?token=secretValue&x=1')).toBe('GET /v1/auth/reset?token=[REDACTED]&x=1');
  });
  it('masks a bearer token', () => {
    expect(maskText('Authorization: Bearer eyJhbGciOi.abc.def')).toBe('Authorization: Bearer [REDACTED]');
  });
  it('leaves ordinary text alone', () => {
    expect(maskText('Nest application successfully started')).toBe('Nest application successfully started');
  });
});

describe('maskData', () => {
  it('redacts secret keys at any depth and masks emails, without changing the input', () => {
    const input = { email: 'carol@example.com', userId: 7, refreshToken: 'abc', nested: { Authorization: 'Bearer x', list: ['dan@example.com', 3] } };
    expect(maskData(input)).toEqual({ email: 'c***@example.com', userId: 7, refreshToken: REDACTED, nested: { Authorization: REDACTED, list: ['d***@example.com', 3] } });
    expect(input.refreshToken).toBe('abc');
  });
  it('handles errors, null and loops', () => {
    const loop: Record<string, unknown> = { a: 1 };
    loop.self = loop;
    expect(maskData(loop)).toEqual({ a: 1, self: '[Circular]' });
    expect(maskData(null)).toBeNull();
    expect(maskData(new Error('mail to eve@example.com failed'))).toEqual({ name: 'Error', message: 'mail to e***@example.com failed' });
  });
});
