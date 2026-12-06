import { SetMetadata } from '@nestjs/common';
import type constants from '../constants';

/** A rule name from the `rateLimit` group in constants: adding a rule there makes it usable here. */
export type RateLimitRule = keyof ReturnType<typeof constants>['rateLimit'];

export const RATE_LIMIT_KEY = 'rateLimit';

/** Put on a route: `@RateLimit('login')`. Enforced by RateLimiterGuard. */
export const RateLimit = (rule: RateLimitRule) => SetMetadata(RATE_LIMIT_KEY, rule);
