import { Prisma } from '@prisma/client';
import type { ErrorRequestHandler } from 'express';
import { HttpError } from './http-error';

// Database error codes worth a precise answer. Full list: https://www.prisma.io/docs/orm/reference/error-reference
const PRISMA_STATUS: Record<string, [number, string]> = {
  P2002: [409, 'Already exists'], // unique constraint
  P2025: [404, 'Not found'], // row to update or delete is not there
  P2003: [400, 'Related record not found'], // foreign key
};

/** A known database error as an HttpError; anything else unchanged. Pure, so each code is unit-tested. */
export function fromPrisma(error: unknown): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && PRISMA_STATUS[error.code]) {
    const [statusCode, message] = PRISMA_STATUS[error.code];
    return new HttpError(statusCode, message);
  }
  return error;
}

/**
 * Registered in app.ts just before errorHandler. A service can let the database decide (a
 * duplicate email fails on the unique index) instead of checking first and racing another request.
 */
export const prismaErrors: ErrorRequestHandler = (error, _req, _res, next) => next(fromPrisma(error));
