import type { Response } from 'express';
import { IResponseDto } from './response-dto';

/**
 * Send a success in the standard shape { statusCode, status, message, data }. Every handler ends
 * with this, so every answer looks the same:
 *   ok(res, note);                                        200, message "Success"
 *   ok(res, note, { statusCode: 201, message: 'Created' });
 */
export function ok<T>(res: Response, data: T, opts: { statusCode?: number; message?: string } = {}): void {
  const statusCode = opts.statusCode ?? 200;
  const body: IResponseDto<T> = { statusCode, status: 'success', message: opts.message ?? 'Success', data: data ?? null };
  res.status(statusCode).json(body);
}
