import { NotFoundException } from '@nestjs/common';
import { cacheKeys } from '..';
import { fakeConfig } from '../../constants/tests/fake-config';
import { fakeDb } from './fake-db';

async function setup(overrides: Record<string, unknown> = {}) {
  const db = fakeDb(fakeConfig({ 'redis.url': '', ...overrides }));
  await db.user.create({ data: { id: 'u1', email: 'a@example.org', role: 'USER' } });
  const open = (id: string, userId = 'u1') => db.sessionService.create({ id, userId, refreshTokenHash: `hash-${id}` }, { userAgent: 'jest', ip: '127.0.0.1' });
  return { ...db, open };
}

describe('SessionService', () => {
  describe('resolve: may this token still be used?', () => {
    it('yes for an open session of an active user, with the current email and role', async () => {
      const { sessionService, open } = await setup();
      await open('s1');
      expect(await sessionService.resolve('u1', 's1')).toEqual({ email: 'a@example.org', role: 'USER' });
    });
    it('no for an unknown session, a session of someone else, and a token without a session id', async () => {
      const { sessionService, open } = await setup();
      await open('s1');
      expect(await sessionService.resolve('u1', 'nope')).toBeNull();
      expect(await sessionService.resolve('someone-else', 's1')).toBeNull();
      expect(await sessionService.resolve('u1', undefined)).toBeNull();
    });
    it('no for a user who is switched off or deleted', async () => {
      const { sessionService, open, users } = await setup();
      await open('s1');
      users[0].isActive = false;
      expect(await sessionService.resolve('u1', 's1')).toBeNull();
      users.length = 0;
      expect(await sessionService.resolve('u1', 's1')).toBeNull();
    });
  });

  describe('cache', () => {
    it('hit: the second check asks the database nothing', async () => {
      const { sessionService, open, session, user } = await setup();
      await open('s1');
      await sessionService.resolve('u1', 's1'); // miss: fills the cache
      session.findFirst.mockClear();
      user.findUnique.mockClear();
      await sessionService.resolve('u1', 's1');
      expect(session.findFirst).not.toHaveBeenCalled();
      expect(user.findUnique).not.toHaveBeenCalled();
    });
    it('expiry: after cacheTtlMs the database is asked again', async () => {
      const { sessionService, open, session, user, clock } = await setup({ 'session.cacheTtlMs': 60_000 });
      await open('s1');
      await sessionService.resolve('u1', 's1');
      session.findFirst.mockClear();
      user.findUnique.mockClear();
      clock.now += 60_001;
      await sessionService.resolve('u1', 's1');
      expect(session.findFirst).toHaveBeenCalledTimes(1);
      expect(user.findUnique).toHaveBeenCalledTimes(1);
    });
    it('a role change is seen at once after invalidateUser, and only after it', async () => {
      const { sessionService, open, users } = await setup();
      await open('s1');
      await sessionService.resolve('u1', 's1');
      users[0].role = 'ADMIN';
      expect((await sessionService.resolve('u1', 's1'))?.role).toBe('USER'); // still cached: why every writer must invalidate
      await sessionService.invalidateUser('u1');
      expect((await sessionService.resolve('u1', 's1'))?.role).toBe('ADMIN');
    });
    it('invalidating one user leaves another user\'s cache alone', async () => {
      const { sessionService, open, user, kvService } = await setup();
      await user.create({ data: { id: 'u2', email: 'b@example.org', role: 'USER' } });
      await open('s1');
      await open('s2', 'u2');
      await sessionService.resolve('u1', 's1');
      await sessionService.resolve('u2', 's2');
      await sessionService.invalidateUser('u1');
      expect(await kvService.get(cacheKeys.authUser('u1'))).toBeNull();
      expect(await kvService.get(cacheKeys.authUser('u2'))).toMatch(/b@example.org/);
    });
  });

  describe('revoke', () => {
    it('one session: refused on the very next check, even though it was cached as valid', async () => {
      const { sessionService, open } = await setup();
      await open('s1');
      await open('s2');
      await sessionService.resolve('u1', 's1');
      await sessionService.revoke('u1', 's1');
      expect(await sessionService.resolve('u1', 's1')).toBeNull();
      expect(await sessionService.resolve('u1', 's2')).not.toBeNull();
    });
    it('404 for a session that is not the caller\'s, or already revoked', async () => {
      const { sessionService, open } = await setup();
      await open('s1');
      await expect(sessionService.revoke('someone-else', 's1')).rejects.toBeInstanceOf(NotFoundException);
      await sessionService.revoke('u1', 's1');
      await expect(sessionService.revoke('u1', 's1')).rejects.toBeInstanceOf(NotFoundException);
    });
    it('all others: keeps the named session, ends the rest, says how many', async () => {
      const { sessionService, open } = await setup();
      await open('s1');
      await open('s2');
      await open('s3');
      expect(await sessionService.revokeAll('u1', 's2')).toBe(2);
      expect((await sessionService.list('u1', 's2')).map((s) => [s.id, s.current])).toEqual([['s2', true]]);
    });
    it('all: with no session to keep, every device is signed out', async () => {
      const { sessionService, open } = await setup();
      await open('s1');
      await open('s2');
      expect(await sessionService.revokeAll('u1')).toBe(2);
      expect(await sessionService.list('u1')).toEqual([]);
    });
  });

  it('create: past the limit, the session unused for longest is signed out', async () => {
    const { sessionService, open } = await setup({ 'session.maxPerUser': 2 });
    await open('old');
    await open('mid');
    await open('new');
    expect((await sessionService.list('u1')).map((s) => s.id)).toEqual(['new', 'mid']);
    expect(await sessionService.resolve('u1', 'old')).toBeNull();
  });
  it('list: never shows the refresh token hash; a long user agent is cut', async () => {
    const { sessionService } = await setup();
    await sessionService.create({ id: 's1', userId: 'u1', refreshTokenHash: 'secret-hash' }, { userAgent: 'x'.repeat(500) });
    const [first] = await sessionService.list('u1', 's1');
    expect(JSON.stringify(first)).not.toMatch(/hash/i);
    expect(first.userAgent).toHaveLength(200);
    expect(first.ip).toBeNull();
  });
  it('rotate: works with the current hash only, and only once', async () => {
    const { sessionService, open } = await setup();
    await open('s1');
    expect(await sessionService.rotate('s1', 'wrong', 'h2')).toBe(false);
    expect(await sessionService.rotate('s1', 'hash-s1', 'h2')).toBe(true);
    expect(await sessionService.rotate('s1', 'hash-s1', 'h3')).toBe(false);
  });
  describe('absolute limit (session.absoluteDays): no session lives longer, however active', () => {
    const DAY = 24 * 60 * 60 * 1000;
    it('create: the session ends absoluteDays after sign-in', async () => {
      const { sessions, open } = await setup({ 'session.absoluteDays': 90 });
      const before = Date.now();
      await open('s1');
      const ends = (sessions[0].expiresAt as Date).getTime();
      expect(ends).toBeGreaterThanOrEqual(before + 90 * DAY);
      expect(ends).toBeLessThan(before + 90 * DAY + 5_000);
    });
    it('rotate: refused once the limit has passed, even with the current hash', async () => {
      const { sessionService, sessions, open } = await setup();
      await open('s1');
      sessions[0].expiresAt = new Date(Date.now() - 1);
      expect(await sessionService.rotate('s1', 'hash-s1', 'h2')).toBe(false);
    });
    it('resolve: a session past its limit is refused (cache miss reads the database)', async () => {
      const { sessionService, sessions, open } = await setup();
      await open('s1');
      sessions[0].expiresAt = new Date(Date.now() - 1);
      expect(await sessionService.resolve('u1', 's1')).toBeNull();
    });
  });
  it('rotate: never on a revoked session', async () => {
    const { sessionService, open } = await setup();
    await open('s1');
    await sessionService.revoke('u1', 's1');
    expect(await sessionService.rotate('s1', 'hash-s1', 'h2')).toBe(false);
  });
  describe('cost of a request', () => {
    const spyOnKv = (kv: object) => ({ get: jest.spyOn(kv as never, 'get'), set: jest.spyOn(kv as never, 'set') });

    it('cache hit: two cache reads, no cache write, no database call at all', async () => {
      const { sessionService, open, session, user, kvService } = await setup();
      await open('s1');
      await sessionService.resolve('u1', 's1'); // the miss that fills the cache
      [session.findFirst, session.updateMany, user.findUnique].forEach((fn) => fn.mockClear());
      const kv = spyOnKv(kvService);
      for (let i = 0; i < 50; i++) await sessionService.resolve('u1', 's1');
      expect(kv.get).toHaveBeenCalledTimes(100);
      expect(kv.set).not.toHaveBeenCalled();
      expect(session.findFirst).not.toHaveBeenCalled();
      expect(session.updateMany).not.toHaveBeenCalled();
      expect(user.findUnique).not.toHaveBeenCalled();
    });
    it('the two reads are sent together, not one after the other', async () => {
      const { sessionService, open, kvService } = await setup();
      await open('s1');
      await sessionService.resolve('u1', 's1');
      const order: string[] = [];
      const real = kvService.get.bind(kvService);
      jest.spyOn(kvService, 'get').mockImplementation(async (key) => {
        order.push(`start ${key.split(':')[1]}`);
        const value = await real(key);
        order.push(`end ${key.split(':')[1]}`);
        return value;
      });
      await sessionService.resolve('u1', 's1');
      expect(order.slice(0, 2)).toEqual(['start session', 'start user']); // both started before either finished
    });
    it('last active: written on a cache miss only, so once per cacheTtlMs and not per request', async () => {
      const { sessionService, open, session, clock } = await setup({ 'session.cacheTtlMs': 60_000 });
      await open('s1');
      session.updateMany.mockClear();
      await sessionService.resolve('u1', 's1'); // miss: one write
      for (let i = 0; i < 20; i++) await sessionService.resolve('u1', 's1'); // hits: no write
      expect(session.updateMany).toHaveBeenCalledTimes(1);
      clock.now += 60_001; // the cache entry expired: the next request is a miss again
      await sessionService.resolve('u1', 's1');
      expect(session.updateMany).toHaveBeenCalledTimes(2);
    });
    it('last active is never written for a session that is refused', async () => {
      const { sessionService, session } = await setup();
      await sessionService.resolve('u1', 'no-such-session');
      expect(session.updateMany).not.toHaveBeenCalled();
    });
  });
});
