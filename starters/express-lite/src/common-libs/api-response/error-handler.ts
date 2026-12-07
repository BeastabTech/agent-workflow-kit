import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { Logger } from '../logger/logger';
import { HttpError, notFound } from './http-error';
import { IResponseDto } from './response-dto';

/** What body-parser and other Express middleware put on their errors. */
type ExpressError = Error & { status?: number; statusCode?: number; type?: string };

/** Any thrown value to { statusCode, body, headers }. Pure, so every case is unit-tested. */
export function toErrorAnswer(error: unknown, isProduction: boolean): { statusCode: number; body: IResponseDto; headers: Record<string, string> } {
  const fail = (statusCode: number, message: string, data: unknown = null, headers: Record<string, string> = {}) => ({
    statusCode,
    body: { statusCode, status: 'fail' as const, message, data },
    headers,
  });
  if (error instanceof HttpError) return fail(error.statusCode, error.message, error.data, error.headers);
  const e = error as ExpressError;
  // Errors from express.json(): broken JSON, body over the limit, wrong charset. The caller's fault, not a bug.
  if (e && e.type === 'entity.parse.failed') return fail(400, 'Body is not valid JSON');
  if (e && e.type === 'entity.too.large') return fail(413, 'Body too large');
  const status = e && (e.status ?? e.statusCode);
  if (typeof status === 'number' && status >= 400 && status < 500) return fail(status, e.message || 'Bad request');
  // Anything else is a bug. Never show its text to callers in production: it can leak internals.
  return fail(500, !isProduction && error instanceof Error ? error.message : 'Internal server error');
}

/**
 * The only place an error becomes an HTTP answer: registered last in app.ts. A 500 is logged with
 * its stack and the request id, so the log line and the caller's x-request-id match.
 */
export function errorHandler(logger: Logger, isProduction: boolean): ErrorRequestHandler {
  return (error, req, res, _next) => {
    const { statusCode, body, headers } = toErrorAnswer(error, isProduction);
    if (statusCode >= 500) logger.error(`${req.method} ${req.originalUrl} failed`, { requestId: res.locals.requestId, error });
    res.set(headers).status(statusCode).json(body);
  };
}

/** A route nobody registered: 404 in the same shape. Registered after every router. */
export const notFoundHandler: RequestHandler = (req, _res, next) => next(notFound(`Cannot ${req.method} ${req.path}`));
