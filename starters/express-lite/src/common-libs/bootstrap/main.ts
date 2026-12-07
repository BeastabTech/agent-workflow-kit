import type { Server } from 'node:http';
import { createApp } from '../../app';
import constants from '../constants';
import { createLogger } from '../logger';
import { checkEnvironment } from '../validation';

/** Reads .env into process.env if there is one. Variables already set (shell, CI, Docker) win. */
function loadEnvFile(): void {
  try {
    process.loadEnvFile();
  } catch {
    // no .env file: every value has a default (.env.example lists them)
  }
}

/**
 * On SIGTERM (a deploy, Ctrl+C): stop taking new connections, let running requests finish, then
 * exit. If they take longer than the grace time, exit anyway.
 */
function closeOnSignal(server: Server, graceMs: number, log: ReturnType<typeof createLogger>): void {
  const stop = (signal: string) => {
    log.info(`${signal}: closing`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), graceMs).unref();
  };
  process.once('SIGTERM', () => stop('SIGTERM'));
  process.once('SIGINT', () => stop('SIGINT'));
}

export const bootstrap = (): void => {
  try {
    loadEnvFile();
    const warnings = checkEnvironment(process.env); // a bad setting stops the app here, not on the first request
    const config = constants();
    const log = createLogger('App', config.log.level);
    warnings.forEach((w) => log.warn(w));
    const server = createApp(config).listen(config.app.port, () => log.info(`Server is running on http://localhost:${config.app.port}/v1`));
    server.on('error', (error) => {
      log.error('Could not start', { error }); // port in use, no permission
      process.exit(1);
    });
    closeOnSignal(server, config.app.shutdownGraceMs, log);
  } catch (error) {
    // A boot failure (bad env) must be loud and stop the process.
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
};
