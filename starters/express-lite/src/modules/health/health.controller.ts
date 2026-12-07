import type { Request, Response } from 'express';
import { ok } from 'common-libs/api-response';

/** For "is it up?" checks. When the app gets a database or another dependency, check it here. */
export const check = (_req: Request, res: Response): void => ok(res, { status: 'up' as const });
