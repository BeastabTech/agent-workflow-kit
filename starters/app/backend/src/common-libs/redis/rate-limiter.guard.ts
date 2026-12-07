import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT_KEY, RateLimitRule } from './rate-limit.decorator';
import { KvService } from './kv.service';
import { countHit, tooManyRequests } from './rate-limit';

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
    const hit = await countHit(this.kv, `rl:${rule}:${who}`, limit);

    res.setHeader('X-RateLimit-Limit', String(limit.points));
    res.setHeader('X-RateLimit-Remaining', String(hit.remaining));
    res.setHeader('X-RateLimit-Reset', String(hit.retryAfterSec));
    if (hit.allowed) return true;

    res.setHeader('Retry-After', String(hit.retryAfterSec));
    throw tooManyRequests(hit.retryAfterSec);
  }
}
