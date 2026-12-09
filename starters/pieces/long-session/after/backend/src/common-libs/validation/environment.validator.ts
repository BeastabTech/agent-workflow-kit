import { Logger } from '@nestjs/common';

type Env = Record<string, unknown>;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Pure check: throws one error naming every broken value, returns warnings for optional ones. */
export function checkEnvironment(env: Env): string[] {
  const problems: string[] = [];
  if (!text(env.DATABASE_URL)) problems.push('DATABASE_URL is missing');
  for (const key of ['JWT_ACCESS_TOKEN_SECRET', 'JWT_REFRESH_TOKEN_SECRET']) {
    if (text(env[key]).length < 16) problems.push(`${key} is missing or shorter than 16 characters`);
  }
  // Same secret for both would let a refresh token be used as an access token.
  if (text(env.JWT_ACCESS_TOKEN_SECRET) && env.JWT_ACCESS_TOKEN_SECRET === env.JWT_REFRESH_TOKEN_SECRET) {
    problems.push('JWT_ACCESS_TOKEN_SECRET and JWT_REFRESH_TOKEN_SECRET must be different');
  }
  // Optional numbers: empty means "use the default", anything else must be a number above zero.
  if (text(env.SESSION_ABSOLUTE_DAYS) && !(Number.isInteger(Number(env.SESSION_ABSOLUTE_DAYS)) && Number(env.SESSION_ABSOLUTE_DAYS) > 0)) problems.push('SESSION_ABSOLUTE_DAYS must be a whole number of days above 0');
  if (text(env.SESSION_CACHE_TTL_SEC) && !(Number(env.SESSION_CACHE_TTL_SEC) > 0)) problems.push('SESSION_CACHE_TTL_SEC must be a number of seconds above 0');
  for (const key of ['GLOBAL_RATE_LIMIT_PER_MIN', 'TRUST_PROXY_HOPS']) {
    const n = Number(env[key]);
    if (text(env[key]) && !(Number.isInteger(n) && n >= 0)) problems.push(`${key} must be a whole number (0 or more)`);
  }
  // A password that opens every account must never exist on a real server.
  if (env.NODE_ENV === 'production' && text(env.DEV_MASTER_PASSWORD)) problems.push('DEV_MASTER_PASSWORD must not be set when NODE_ENV is production');
  if (problems.length) throw new Error(`Environment not ready: ${problems.join('; ')}. See backend/.env.example for every variable.`);

  const warnings: string[] = [];
  if (!text(env.REDIS_URL)) warnings.push('REDIS_URL is empty: rate limits are kept in memory (fine for one process only).');
  return warnings;
}

/**
 * Given to ConfigModule as `validate`, so it runs once at boot: a wrong setup stops the app at
 * start with a clear message instead of failing on the first request.
 */
export function validateEnvironment(env: Env): Env {
  const logger = new Logger('Environment');
  for (const warning of checkEnvironment(env)) logger.warn(warning);
  return env;
}
