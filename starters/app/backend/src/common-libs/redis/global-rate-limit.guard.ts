import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KvService } from './kv.service';
import { countHit, Limit, tooManyRequests } from './rate-limit';

/**
 * The first global guard: a limit per address on every route, before the token is even read.
 * A cheap first line against one client flooding the API. Per-route limits (@RateLimit) still
 * apply after it. A real flood is stopped in front of the app (proxy, load balancer); this one is
 * for a single noisy client.
 *
 * Cost: one KvService counter per request (Redis, or memory). No database.
 * Off when globalRateLimit.points is 0 (GLOBAL_RATE_LIMIT_PER_MIN=0), for load tests.
 * Behind a proxy set TRUST_PROXY_HOPS, or every caller has the proxy's address and shares one counter.
 */
@Injectable()
export class GlobalRateLimitGuard implements CanActivate {
  constructor(private readonly config: ConfigService, private readonly kv: KvService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const limit = this.config.get<Limit>('globalRateLimit');
    if (!limit?.points) return true;
    const http = context.switchToHttp();
    const hit = await countHit(this.kv, `rl:global:${http.getRequest<{ ip?: string }>().ip ?? 'unknown'}`, limit);
    if (hit.allowed) return true;
    http.getResponse<{ setHeader(name: string, value: string): void }>().setHeader('Retry-After', String(hit.retryAfterSec));
    throw tooManyRequests(hit.retryAfterSec);
  }
}
