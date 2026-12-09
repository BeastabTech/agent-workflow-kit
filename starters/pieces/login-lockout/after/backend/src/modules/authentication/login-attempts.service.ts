import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { KvService } from 'common-libs/redis';
import { createHash } from 'crypto';

interface LockoutRule {
  maxFailures: number;
  windowMinutes: number;
  lockMinutes: number;
}

const MINUTE = 60 * 1000;
// The email is hashed in the key: the store never holds a readable address.
const keyOf = (kind: 'failures' | 'locked', email: string) => `auth:login-${kind}:${createHash('sha256').update(email.trim().toLowerCase()).digest('hex').slice(0, 32)}`;

/**
 * Failed sign-ins counted per account, not per address: credential stuffing spreads one account's
 * guesses over many addresses, which a per-address rate limit never sees. After maxFailures within
 * windowMinutes the account is locked for lockMinutes; while locked even the right password gets 429,
 * so guessing stops being useful. The lock is temporary on purpose: a permanent lock would let anyone
 * lock any user out. Unknown emails are counted the same way, so the lock reveals nothing.
 */
@Injectable()
export class LoginAttemptsService {
  constructor(private readonly kvService: KvService, private readonly config: ConfigService) {}

  async assertNotLocked(email: string): Promise<void> {
    if (await this.kvService.get(keyOf('locked', email))) {
      throw new HttpException(`Too many failed sign-ins for this account. Try again in ${this.rule.lockMinutes} minutes.`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  async recordFailure(email: string): Promise<void> {
    const { count } = await this.kvService.incrWithTtl(keyOf('failures', email), this.rule.windowMinutes * MINUTE);
    if (count < this.rule.maxFailures) return;
    await this.kvService.set(keyOf('locked', email), '1', this.rule.lockMinutes * MINUTE);
    await this.kvService.del(keyOf('failures', email));
  }

  async clear(email: string): Promise<void> {
    await this.kvService.del(keyOf('failures', email));
  }

  private get rule(): LockoutRule {
    return this.config.get<LockoutRule>('login.lockout') as LockoutRule;
  }
}
