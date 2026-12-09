import { ConsoleLogger, Logger } from '@nestjs/common';
import { AppLogger } from '../app-logger';

describe('AppLogger', () => {
  afterEach(() => jest.restoreAllMocks());

  it('masks the message and every value before printing, at every level', () => {
    const calls: unknown[][] = [];
    for (const level of ['log', 'warn', 'debug', 'verbose'] as const) {
      jest.spyOn(ConsoleLogger.prototype, level).mockImplementation((...args: unknown[]) => void calls.push([level, ...args]));
    }
    const logger = new AppLogger();
    logger.log('link for bob@example.com token=abc', { token: 'abc', userId: 1 }, 'AuthService');
    logger.warn('token=zzz refused', 'AuthService');
    expect(calls[0]).toEqual(['log', 'link for b***@example.com token=[REDACTED]', { token: '[REDACTED]', userId: 1 }, 'AuthService']);
    expect(calls[1]).toEqual(['warn', 'token=[REDACTED] refused', 'AuthService']);
  });

  it('masks errors, keeping the stack text readable', () => {
    const spy = jest.spyOn(ConsoleLogger.prototype, 'error').mockImplementation(() => undefined);
    new AppLogger().error('GET /v1/auth/reset?token=abc', 'Error: boom\n    at x', 'Error');
    expect(spy).toHaveBeenCalledWith('GET /v1/auth/reset?token=[REDACTED]', 'Error: boom\n    at x', 'Error');
  });

  it('once installed, every new Logger(Name) in the app goes through it', () => {
    const spy = jest.spyOn(ConsoleLogger.prototype, 'log').mockImplementation(() => undefined);
    Logger.overrideLogger(new AppLogger());
    new Logger('UsersService').log('created amy@example.com');
    expect(spy).toHaveBeenCalledWith('created a***@example.com', 'UsersService');
    Logger.overrideLogger(new ConsoleLogger());
  });
});
