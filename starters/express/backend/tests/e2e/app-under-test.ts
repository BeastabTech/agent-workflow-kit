// The real app for end-to-end tests: createApp, the same function production runs, with a real
// Postgres (TEST_DATABASE_URL, set by env.ts) and the in-memory KvService.
import { PrismaClient } from '@prisma/client';
import { createApp } from '../../src/app';
import constants, { AppConfig } from '../../src/common-libs/constants';
import { JwtPayloadDto, TokenService } from '../../src/common-libs/jwt';
import { KvService } from '../../src/common-libs/redis';

/** A fresh app. Settings are read now, so a test that changes process.env first gets its own values. */
export function appUnderTest(prisma: PrismaClient) {
  const config: AppConfig = constants();
  config.log.level = 'error'; // keep the test output readable
  const kv = new KvService('');
  return { app: createApp({ config, prisma, kv }), config, kv };
}

/** An access token signed like the real ones; `overrides` changes a setting, for example accessTokenExpiry: '-1s'. */
export const accessToken = (config: AppConfig, payload: Omit<JwtPayloadDto, 'role'> & { role: string }, overrides: Partial<AppConfig['jwt']> = {}) =>
  new TokenService({ ...config.jwt, ...overrides }).signAccess(payload as JwtPayloadDto);
