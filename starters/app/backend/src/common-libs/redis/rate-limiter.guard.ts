import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT_KEY, RateLimitRule } from './rate-limit.decorator';
import { KvService } from './kv.service';

/**
 * Fixed-window limit for routes marked with @RateLimit. One counter per signed-in user, or per
 * address when nobody is signed in (login, register). Sends the usual X-RateLimit headers, and
 * 429 with Retry-After when the limit is passed.
 */
@Injectable()
export class RateLimiterGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly config: ConfigService, private readonly kv: KvService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.get<RateLimitRule | undefined>(RATE_LIMIT_KEY, context.getHandler());
    const limit = rule && this.config.get<{ points: number; windowSec: number }>(`rateLimit.${rule}`);
    if (!rule || !limit) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<{ user?: { userId?: string }; ip?: string }>();
    const res = http.getResponse<{ setHeader(name: string, value: string): void }>();
    const who = req.user?.userId ? `user:${req.user.userId}` : `ip:${req.ip ?? 'unknown'}`;
    const { count, ttlMs } = await this.kv.incrWithTtl(`rl:${rule}:${who}`, limit.windowSec * 1000);
    const retryAfterSec = Math.max(1, Math.ceil(ttlMs / 1000));

    res.setHeader('X-RateLimit-Limit', String(limit.points));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, limit.points - count)));
    res.setHeader('X-RateLimit-Reset', String(retryAfterSec));
    if (count <= limit.points) return true;

    res.setHeader('Retry-After', String(retryAfterSec));
    throw new HttpException(`Too many requests. Try again in ${retryAfterSec} seconds.`, HttpStatus.TOO_MANY_REQUESTS);
  }
}
