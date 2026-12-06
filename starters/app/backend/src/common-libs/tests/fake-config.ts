import { ConfigService } from '@nestjs/config';
import constants from '../constants';

/** A ConfigService for unit specs: the real constants, with single values replaced: fakeConfig({ 'redis.url': '' }). */
export function fakeConfig(overrides: Record<string, unknown> = {}): ConfigService {
  const all = constants() as Record<string, unknown>;
  const get = (key: string) => (key in overrides ? overrides[key] : key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], all));
  return { get } as unknown as ConfigService;
}
