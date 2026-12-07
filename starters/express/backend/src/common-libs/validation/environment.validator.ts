type Env = Record<string, string | undefined>;

const LEVELS = ['debug', 'info', 'warn', 'error'];

/**
 * Pure check, run once at start: throws one error naming every broken value, returns warnings for
 * optional ones. A wrong setup stops the app at start, not on the first request.
 */
export function checkEnvironment(env: Env): string[] {
  const problems: string[] = [];
  if (!env.DATABASE_URL) problems.push('DATABASE_URL is missing');
  for (const key of ['JWT_ACCESS_TOKEN_SECRET', 'JWT_REFRESH_TOKEN_SECRET']) {
    if ((env[key] ?? '').length < 16) problems.push(`${key} is missing or shorter than 16 characters`);
  }
  // Same secret for both would let a refresh token be used as an access token.
  if (env.JWT_ACCESS_TOKEN_SECRET && env.JWT_ACCESS_TOKEN_SECRET === env.JWT_REFRESH_TOKEN_SECRET) {
    problems.push('JWT_ACCESS_TOKEN_SECRET and JWT_REFRESH_TOKEN_SECRET must be different');
  }
  // Optional numbers: empty means "use the default".
  if (env.SESSION_CACHE_TTL_SEC && !(Number(env.SESSION_CACHE_TTL_SEC) > 0)) problems.push('SESSION_CACHE_TTL_SEC must be a number of seconds above 0');
  for (const key of ['APP_PORT', 'GLOBAL_RATE_LIMIT_PER_MIN', 'TRUST_PROXY_HOPS']) {
    if (env[key] && !/^\d+$/.test(env[key] as string)) problems.push(`${key} must be a whole number (0 or more)`);
  }
  if (env.LOG_LEVEL && !LEVELS.includes(env.LOG_LEVEL)) problems.push(`LOG_LEVEL must be one of ${LEVELS.join(', ')}`);
  // A password that opens every account must never exist on a real server.
  if (env.NODE_ENV === 'production' && env.DEV_MASTER_PASSWORD) problems.push('DEV_MASTER_PASSWORD must not be set when NODE_ENV is production');
  if (problems.length) throw new Error(`Environment not ready: ${problems.join('; ')}. See backend/.env.example for every variable.`);

  const warnings: string[] = [];
  if (!env.REDIS_URL) warnings.push('REDIS_URL is empty: rate limits and the session cache are kept in memory (fine for one process only).');
  if (env.NODE_ENV === 'production' && !env.CORS_WHITELIST) warnings.push('CORS_WHITELIST is empty: no browser origin may call the API.');
  return warnings;
}
