import { Logger } from '@nestjs/common';

type Env = Record<string, unknown>;
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Pure check: throws one error naming every broken value, returns warnings for optional ones.
 * Nothing is required yet. When a feature needs a variable (a database URL, a secret), add its
 * rule to `problems` here, so a wrong setup stops the app at start and not on the first request.
 */
export function checkEnvironment(env: Env): string[] {
  const problems: string[] = [];
  const port = text(env.APP_PORT);
  if (port && !/^\d+$/.test(port)) problems.push('APP_PORT must be a number');
  if (problems.length) throw new Error(`Environment not ready: ${problems.join('; ')}. See .env.example for every variable.`);

  const warnings: string[] = [];
  return warnings;
}

/** Given to ConfigModule as `validate`, so it runs once at boot. */
export function validateEnvironment(env: Env): Env {
  const logger = new Logger('Environment');
  for (const warning of checkEnvironment(env)) logger.warn(warning);
  return env;
}
