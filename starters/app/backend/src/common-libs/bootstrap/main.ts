import { INestApplication, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from '../../app.module';
import { CorsService } from '../cors';
import { AppLogger } from '../logger';
import { SwaggerService } from '../swagger';
import { ValidationPipeCustom } from '../validation';

/**
 * Everything that makes the HTTP app behave the same everywhere. The end-to-end tests call this on
 * their own app instance, so a test runs against exactly what production runs.
 * (Guards, the response interceptor and the error filter are registered in app.module.ts.)
 */
export const setupApp = <T extends INestApplication>(app: T): T => {
  const config = app.get(ConfigService);
  // Every Logger(Name) line, and Nest's own, is masked from here on: no token or full email in a log.
  app.useLogger(new AppLogger());
  // Behind a proxy every request arrives from the proxy's address, so rate limits would count all
  // callers as one. Trusting exactly that many hops makes req.ip the caller's address again.
  const hops = config.get<number>('app.trustProxyHops') ?? 0;
  if (hops > 0) app.getHttpAdapter().getInstance().set('trust proxy', hops);
  app.use(helmet());
  app.useGlobalPipes(ValidationPipeCustom);
  app.enableVersioning({ type: VersioningType.URI }); // each controller declares its version: /v1/...
  app.enableShutdownHooks(); // close database and Redis connections on SIGTERM
  app.enableCors({ ...new CorsService(config).getCorsConfig(), exposedHeaders: ['Idempotent-Replayed', 'Retry-After'] }); // let browser code read these
  new SwaggerService(app).setup();
  return app;
};

// bufferLogs: lines written while the app starts wait for the masking logger instead of printing raw.
export const configureApp = async () => setupApp(await NestFactory.create(AppModule, { bufferLogs: true }));

export const bootstrap = async () => {
  try {
    const app = await configureApp();
    const port = app.get(ConfigService).get<number>('app.port') ?? 3000;
    await app.listen(port);
    console.log(`Server is running on http://localhost:${port}/v1   docs: http://localhost:${port}/docs`);
  } catch (error) {
    // A boot failure (bad env, port in use) must be loud and stop the process.
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
};
