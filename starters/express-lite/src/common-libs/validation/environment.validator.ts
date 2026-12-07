type Env = Record<string, string | undefined>;

const LEVELS = ['debug', 'info', 'warn', 'error'];

/**
 * Pure check, run once at start: throws one error naming every broken value, returns warnings for
 * optional ones. When a feature needs a variable (a database URL, a secret), add its rule here, so
 * a wrong setup stops the app at start and not on the first request.
 */
export function checkEnvironment(env: Env): string[] {
  const problems: string[] = [];
  for (const name of ['APP_PORT', 'GLOBAL_RATE_LIMIT_PER_MIN', 'TRUST_PROXY_HOPS']) {
    const value = env[name];
    if (value && !/^\d+$/.test(value)) problems.push(`${name} must be a whole number`);
  }
  if (env.LOG_LEVEL && !LEVELS.includes(env.LOG_LEVEL)) problems.push(`LOG_LEVEL must be one of ${LEVELS.join(', ')}`);
  if (problems.length) throw new Error(`Environment not ready: ${problems.join('; ')}. See .env.example for every variable.`);

  const warnings: string[] = [];
  if (env.NODE_ENV === 'production' && !env.CORS_WHITELIST) warnings.push('CORS_WHITELIST is empty: no browser origin may call the API.');
  return warnings;
}
