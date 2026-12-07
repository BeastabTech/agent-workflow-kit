import { badRequest, conflict, forbidden, HttpError, notFound, tooManyRequests, unauthorized, unprocessable } from '../http-error';

describe('http errors', () => {
  it('each helper carries its status and message', () => {
    expect([badRequest(), unauthorized(), forbidden(), notFound('Note not found'), conflict(), unprocessable()].map((e) => [e.statusCode, e.message])).toEqual([
      [400, 'Bad request'],
      [401, 'Unauthorized'],
      [403, 'Forbidden'],
      [404, 'Note not found'],
      [409, 'Conflict'],
      [422, 'Unprocessable'],
    ]);
  });

  it('is a real Error, so a stack trace points at the throw', () => {
    const e = badRequest('x', { errors: ['a'] });
    expect(e).toBeInstanceOf(Error);
    expect(e).toBeInstanceOf(HttpError);
    expect(e.data).toEqual({ errors: ['a'] });
  });

  it('429 says when to come back, in whole seconds, at least 1', () => {
    expect(tooManyRequests(54.2).headers).toEqual({ 'Retry-After': '55' });
    expect(tooManyRequests(54.2).message).toBe('Too many requests. Try again in 55 seconds.');
    expect(tooManyRequests(0).headers).toEqual({ 'Retry-After': '1' });
  });
});
