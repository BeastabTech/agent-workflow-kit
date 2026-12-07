/**
 * An error with an HTTP status. Services throw these; the error handler turns them into the
 * standard answer. Anything else that is thrown is treated as a bug (500).
 *   throw notFound('Note not found');
 *   throw conflict('Email already used');
 */
export class HttpError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
    readonly data: unknown = null,
    readonly headers: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message = 'Bad request', data: unknown = null) => new HttpError(400, message, data);
export const unauthorized = (message = 'Unauthorized') => new HttpError(401, message);
export const forbidden = (message = 'Forbidden') => new HttpError(403, message);
export const notFound = (message = 'Not found') => new HttpError(404, message);
export const conflict = (message = 'Conflict') => new HttpError(409, message);
export const tooManyRequests = (retryAfterSec: number) => {
  const seconds = Math.max(1, Math.ceil(retryAfterSec));
  return new HttpError(429, `Too many requests. Try again in ${seconds} seconds.`, null, { 'Retry-After': String(seconds) });
};
export const unprocessable = (message = 'Unprocessable') => new HttpError(422, message);
