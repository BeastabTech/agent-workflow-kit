import type { RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import type { Logger } from './logger';

/** A request id from a caller or proxy is kept only if it is short and plain, so it cannot forge log lines. */
const SAFE_ID = /^[\w-]{1,64}$/;

/**
 * Gives every request an id (res.locals.requestId, and the x-request-id answer header) and logs one
 * line when the answer is sent: method, path, status, time. To trace a bug, take the id from the
 * failing answer and search the log for it.
 */
export function requestLog(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const given = req.get('x-request-id');
    const requestId = given && SAFE_ID.test(given) ? given : randomUUID();
    res.locals.requestId = requestId;
    res.setHeader('x-request-id', requestId);
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
      logger[level](`${req.method} ${req.originalUrl.split('?')[0]} ${res.statusCode} ${ms.toFixed(1)}ms`, { requestId });
    });
    next();
  };
}
