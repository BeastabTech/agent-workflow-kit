// Writes the API description to backend/openapi.json without starting the server or touching the
// database. Run with `npm run openapi`. The frontend generates its types from that file, so the
// two sides cannot drift apart unnoticed.
import { writeFileSync } from 'fs';
import { resolve } from 'path';

// Describing routes needs no real settings. Fill what the boot check requires, so this also runs
// where there is no .env (a build server). Redis is switched off: nothing here uses it.
process.env.DATABASE_URL ||= 'postgresql://unused';
process.env.JWT_ACCESS_TOKEN_SECRET ||= 'unused-unused-unused';
process.env.JWT_REFRESH_TOKEN_SECRET ||= 'unused-unused-unused-2';
process.env.REDIS_URL = '';

async function main() {
  // Imported after the lines above so the modules see that environment.
  const { NestFactory } = await import('@nestjs/core');
  const { AppModule } = await import('./app.module');
  const { setupApp } = await import('./common-libs/bootstrap');
  const { SwaggerService } = await import('./common-libs/swagger');
  const app = setupApp(await NestFactory.create(AppModule, { logger: false }));
  const file = resolve(__dirname, '..', 'openapi.json');
  writeFileSync(file, JSON.stringify(new SwaggerService(app).buildDocument(), null, 2) + '\n');
  await app.close();
  console.log(`Wrote ${file}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
