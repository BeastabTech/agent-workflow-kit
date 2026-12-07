import type { CorsOptions } from 'cors';
import type { AppConfig } from '../constants';

/**
 * Which browser pages may call the API: only the origins in CORS_WHITELIST. Calls without an
 * Origin header (curl, servers, mobile apps) are not affected by CORS at all.
 * exposedHeaders lets browser code read these answer headers.
 */
export const corsOptions = (config: AppConfig): CorsOptions => ({
  origin: config.cors.whitelistUrls.length ? config.cors.whitelistUrls : false,
  credentials: true,
  exposedHeaders: ['Idempotent-Replayed', 'Retry-After', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'x-request-id'],
});
