import { PrismaClient } from '@prisma/client';
import type { Server } from 'node:http';
import { createApp, createServices } from '../../app';
import constants from '../constants';
import { createLogger, Logger } from '../logger';
import { KvService } from '../redis';
import { checkEnvironment } from '../validation/environment.validator';

/** Reads .env into process.env if there is one. Variables already set (shell, CI, Docker) win. */
function loadEnvFile(): void {
  try {
    process.loadEnvFile();
  } catch {
    // no .env file: npm run setup writes one from .env.example
  }
}

/**
 * On SIGTERM (a deploy, Ctrl+C): stop taking new connections, let running requests finish, close
 * the database and Redis connections, then exit. If that takes longer than the grace time, exit anyway.
 */
function closeOnSignal(server: Server, graceMs: number, close: () => Promise<void>, log: Logger): void {
  const stop = (signal: string) => {
    log.info(`${signal}: closing`);
    server.close(() => close().finally(() => process.exit(0)));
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

    // The two outside connections, made once. Prisma connects on the first query, so the app starts
    // even while the database is still starting; /v1/health says when it is ready.
    const prisma = new PrismaClient();
    const kv = new KvService(config.redis.url, { log: createLogger('Kv', config.log.level) });
    const services = createServices({ config, prisma, kv });
    void services.auth.warnIfDefaultAdminPassword(log);

    const server = createApp({ config, prisma, kv }, services).listen(config.app.port, () => {
      log.info(`Server is running on http://localhost:${config.app.port}/v1   docs: http://localhost:${config.app.port}/docs`);
    });
    server.on('error', (error) => {
      log.error('Could not start', { error }); // port in use, no permission
      process.exit(1);
    });
    closeOnSignal(server, config.app.shutdownGraceMs, async () => {
      kv.close();
      await prisma.$disconnect();
    }, log);
  } catch (error) {
    // A boot failure (bad env) must be loud and stop the process.
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
};
