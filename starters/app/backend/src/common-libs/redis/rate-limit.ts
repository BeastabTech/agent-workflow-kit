import { HttpException, HttpStatus } from '@nestjs/common';
import { KvService } from './kv.service';

/** A limit: this many requests per window. */
export interface Limit {
  points: number;
  windowSec: number;
}

export interface Hit {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/** Count one request on `key` (fixed window). Shared by both rate limit guards, so they count the same way. */
export async function countHit(kv: KvService, key: string, limit: Limit): Promise<Hit> {
  const { count, ttlMs } = await kv.incrWithTtl(key, limit.windowSec * 1000);
  return { allowed: count <= limit.points, remaining: Math.max(0, limit.points - count), retryAfterSec: Math.max(1, Math.ceil(ttlMs / 1000)) };
}

export const tooManyRequests = (retryAfterSec: number) =>
  new HttpException(`Too many requests. Try again in ${retryAfterSec} seconds.`, HttpStatus.TOO_MANY_REQUESTS);
