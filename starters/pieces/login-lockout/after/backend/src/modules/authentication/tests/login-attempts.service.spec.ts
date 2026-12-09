import { HttpException } from '@nestjs/common';
import { fakeConfig } from 'common-libs/constants/tests/fake-config';
import { KvService } from 'common-libs/redis';
import { LoginAttemptsService } from '../login-attempts.service';

const MIN = 60 * 1000;

function setup() {
  const config = fakeConfig({ 'redis.url': '', 'login.lockout': { maxFailures: 3, windowMinutes: 15, lockMinutes: 10 } });
  const clock = { now: 1_000 };
  const kv = new KvService(config, () => clock.now);
  return { attempts: new LoginAttemptsService(kv, config), clock };
}

const isLocked = async (attempts: LoginAttemptsService, email: string) =>
  attempts.assertNotLocked(email).then(
    () => false,
    (e: HttpException) => e.getStatus() === 429,
  );

describe('LoginAttemptsService', () => {
  it('locks one account after maxFailures, with a 429; other accounts are not affected', async () => {
    const { attempts } = setup();
    for (let i = 0; i < 2; i++) await attempts.recordFailure('a@example.org');
    expect(await isLocked(attempts, 'a@example.org')).toBe(false);
    await attempts.recordFailure('a@example.org');
    expect(await isLocked(attempts, 'a@example.org')).toBe(true);
    expect(await isLocked(attempts, 'b@example.org')).toBe(false);
  });
  it('the same account in another case is the same account', async () => {
    const { attempts } = setup();
    for (let i = 0; i < 3; i++) await attempts.recordFailure('A@Example.org');
    expect(await isLocked(attempts, 'a@example.org')).toBe(true);
  });
  it('a success clears the count', async () => {
    const { attempts } = setup();
    for (let i = 0; i < 2; i++) await attempts.recordFailure('a@example.org');
    await attempts.clear('a@example.org');
    for (let i = 0; i < 2; i++) await attempts.recordFailure('a@example.org');
    expect(await isLocked(attempts, 'a@example.org')).toBe(false);
  });
  it('the lock ends by itself after lockMinutes', async () => {
    const { attempts, clock } = setup();
    for (let i = 0; i < 3; i++) await attempts.recordFailure('a@example.org');
    clock.now += 10 * MIN + 1;
    expect(await isLocked(attempts, 'a@example.org')).toBe(false);
  });
  it('failures older than windowMinutes are forgotten', async () => {
    const { attempts, clock } = setup();
    for (let i = 0; i < 2; i++) await attempts.recordFailure('a@example.org');
    clock.now += 15 * MIN + 1;
    await attempts.recordFailure('a@example.org');
    expect(await isLocked(attempts, 'a@example.org')).toBe(false);
  });
  it('the 429 says when to come back', async () => {
    const { attempts } = setup();
    for (let i = 0; i < 3; i++) await attempts.recordFailure('a@example.org');
    await expect(attempts.assertNotLocked('a@example.org')).rejects.toThrow(/10 minutes/);
  });
});
