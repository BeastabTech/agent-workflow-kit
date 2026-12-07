import { HttpError, tooManyRequests } from '../http-error';
import { toErrorAnswer } from '../error-handler';

describe('toErrorAnswer', () => {
  it('an HttpError keeps its status, message, data and headers', () => {
    expect(toErrorAnswer(new HttpError(400, 'Validation failed', { errors: ['title: Required'] }), true)).toEqual({
      statusCode: 400,
      body: { statusCode: 400, status: 'fail', message: 'Validation failed', data: { errors: ['title: Required'] } },
      headers: {},
    });
    expect(toErrorAnswer(tooManyRequests(10), true).headers).toEqual({ 'Retry-After': '10' });
  });

  it('broken JSON and a too large body are the caller\'s fault', () => {
    expect(toErrorAnswer(Object.assign(new Error('x'), { type: 'entity.parse.failed', status: 400 }), true).body.message).toBe('Body is not valid JSON');
    expect(toErrorAnswer(Object.assign(new Error('x'), { type: 'entity.too.large', status: 413 }), true).statusCode).toBe(413);
  });

  it('a bug is a 500; its text is shown only outside production', () => {
    expect(toErrorAnswer(new Error('db password wrong'), true).body.message).toBe('Internal server error');
    expect(toErrorAnswer(new Error('db password wrong'), false).body.message).toBe('db password wrong');
    expect(toErrorAnswer('a string was thrown', false).statusCode).toBe(500);
  });
});
