import { z } from 'zod';
import { HttpError } from '../../api-response/http-error';
import { parse } from '../parse';

const body = z.object({ title: z.string().trim().min(1).max(100), done: z.boolean().default(false) });

describe('parse', () => {
  it('returns the typed value with defaults, and drops unknown keys', () => {
    expect(parse(body, { title: '  Buy milk ', extra: 1 })).toEqual({ title: 'Buy milk', done: false });
  });

  it('throws a 400 listing every problem with its field', () => {
    try {
      parse(body, { title: '', done: 'yes' });
      throw new Error('no error');
    } catch (e) {
      expect(e).toBeInstanceOf(HttpError);
      expect((e as HttpError).statusCode).toBe(400);
      expect((e as HttpError).message).toBe('Validation failed');
      expect((e as HttpError).data).toEqual({ errors: [expect.stringMatching(/^title:/), expect.stringMatching(/^done:/)] });
    }
  });

  it('a strict schema names each unknown key, so a client sees what it must not send', () => {
    expect(() => parse(body.strict(), { title: 'x', role: 'ADMIN', createdBy: 'me' })).toThrow(
      expect.objectContaining({ data: { errors: ['role should not exist', 'createdBy should not exist'] } }),
    );
  });

  it('a missing body is a 400, not a crash', () => {
    expect(() => parse(body, undefined)).toThrow(HttpError);
  });
});
