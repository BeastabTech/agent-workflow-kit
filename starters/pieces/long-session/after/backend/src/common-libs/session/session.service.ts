import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma';
import { KvService } from '../redis';
import { UserRole } from '../user-roles';
import { cacheKeys } from './cache-keys';
import { SessionDto, SessionMetaDto } from './session.dto';

/** What a request needs to know about its caller, fresh from the database or at most cacheTtlMs old. */
export interface AuthState {
  email: string;
  role: UserRole;
}

interface CachedUser extends AuthState {
  isActive: boolean;
}

const VALID = '1';
const REVOKED = '0'; // a revoke is final, so "revoked" can be cached as safely as "valid"

/**
 * Signed-in devices, and the answer to "may this token still be used?".
 *
 * The database is the truth: a session is valid while its row exists and is not revoked, and the
 * user's role and isActive are read from the user row. KvService only saves database reads for a
 * short time. Every change here corrects the matching cache key, so a revoke, a role change or a
 * deactivation takes effect on the next request. If the cache store is down nothing is
 * skipped: the database answers, and if the database cannot answer the request fails.
 *
 * Cost of one request (resolve):
 *   cache hit   2 cache reads, sent together. No database.
 *   cache miss  once per session.cacheTtlMs (SESSION_CACHE_TTL_SEC): 1 database read for the
 *               session, 1 for the user, 1 write of lastActiveAt.
 *
 * Eventually consistent, on purpose: a request that read the old row just before a change can put
 * that old answer back into the cache just after the change. It stays at most cacheTtlMs.
 * docs/CONCURRENCY.md, "cache and invalidation", says how to close that gap if a project needs it.
 */
@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService, private readonly kvService: KvService, private readonly config: ConfigService) {}

  /** A new session for a login. The caller makes the id first, because the tokens carry it. Past the limit, the sessions unused for longest are signed out. */
  async create(session: { id: string; userId: string; refreshTokenHash: string }, meta: SessionMetaDto = {}): Promise<void> {
    // The hard end of this login: after it the user signs in again, however active they were.
    const expiresAt = new Date(Date.now() + this.config.get<number>('session.absoluteDays')! * 24 * 60 * 60 * 1000);
    await this.prisma.session.create({ data: { ...session, expiresAt, userAgent: meta.userAgent?.slice(0, 200) ?? null, ip: meta.ip ?? null } });
    const tooMany = await this.prisma.session.findMany({
      where: { userId: session.userId, revokedAt: null },
      orderBy: { lastActiveAt: 'desc' },
      skip: this.config.get<number>('session.maxPerUser'),
      select: { id: true },
    });
    await this.revokeIds(tooMany.map((s) => s.id));
  }

  /**
   * Replace the session's refresh token. true = done.
   * One database statement checks the old hash and writes the new one, so when the same token
   * arrives twice at the same moment exactly one caller gets true.
   */
  async rotate(sessionId: string, oldHash: string, newHash: string): Promise<boolean> {
    const { count } = await this.prisma.session.updateMany({
      where: { id: sessionId, refreshTokenHash: oldHash, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { refreshTokenHash: newHash, lastActiveAt: new Date() },
    });
    return count === 1;
  }

  /** null = refuse the request: the session was revoked or never existed, or the user is gone or switched off. */
  async resolve(userId: string, sessionId?: string): Promise<AuthState | null> {
    if (!sessionId) return null;
    // Neither lookup needs the other's answer, so both go out at once: one wait instead of two.
    const [open, user] = await Promise.all([this.isActive(userId, sessionId), this.cachedUser(userId)]);
    return open && user?.isActive ? { email: user.email, role: user.role } : null;
  }

  async isActive(userId: string, sessionId: string): Promise<boolean> {
    const key = cacheKeys.authSession(sessionId);
    const cached = await this.kvService.get(key);
    if (cached !== null) return cached === VALID;
    const row = await this.prisma.session.findFirst({ where: { id: sessionId, userId, revokedAt: null, expiresAt: { gt: new Date() } }, select: { id: true } });
    if (!row) return false;
    await this.kvService.set(key, VALID, this.cacheTtlMs);
    // lastActiveAt is written here, on a cache miss, and not on every request: so it is at most cacheTtlMs old.
    await this.prisma.session.updateMany({ where: { id: sessionId, revokedAt: null }, data: { lastActiveAt: new Date() } });
    return true;
  }

  async list(userId: string, currentSessionId?: string): Promise<SessionDto[]> {
    const rows = await this.prisma.session.findMany({ where: { userId, revokedAt: null }, orderBy: { lastActiveAt: 'desc' } });
    return rows.map((s) => ({ id: s.id, userAgent: s.userAgent, ip: s.ip, createdAt: s.createdAt, lastActiveAt: s.lastActiveAt, current: s.id === currentSessionId }));
  }

  /** Sign out one device of this user. 404 for an id that is not theirs: it must look the same as an id that does not exist. */
  async revoke(userId: string, sessionId: string): Promise<void> {
    const owned = await this.prisma.session.findFirst({ where: { id: sessionId, userId, revokedAt: null }, select: { id: true } });
    if (!owned) throw new NotFoundException('Session not found');
    await this.revokeIds([sessionId]);
  }

  /** Sign out every device of this user except `keepSessionId` (none kept when it is left out). Returns how many. */
  async revokeAll(userId: string, keepSessionId?: string): Promise<number> {
    const rows = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, ...(keepSessionId ? { id: { not: keepSessionId } } : {}) },
      select: { id: true },
    });
    return this.revokeIds(rows.map((s) => s.id));
  }

  /** Forget what is cached about a user. Call after any change to role or isActive, and after a delete. */
  async invalidateUser(userId: string): Promise<void> {
    await this.kvService.del(cacheKeys.authUser(userId));
  }

  private get cacheTtlMs(): number {
    return this.config.get<number>('session.cacheTtlMs') as number;
  }

  private async cachedUser(userId: string): Promise<CachedUser | null> {
    const key = cacheKeys.authUser(userId);
    const hit = await this.kvService.get(key);
    if (hit) return JSON.parse(hit) as CachedUser;
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, role: true, isActive: true } });
    if (user) await this.kvService.set(key, JSON.stringify(user), this.cacheTtlMs);
    return user;
  }

  /** Database first, cache second: if the cache write fails, the "valid" entry still expires by itself. */
  private async revokeIds(ids: string[]): Promise<number> {
    if (!ids.length) return 0;
    const { count } = await this.prisma.session.updateMany({ where: { id: { in: ids }, revokedAt: null }, data: { revokedAt: new Date() } });
    await Promise.all(ids.map((id) => this.kvService.set(cacheKeys.authSession(id), REVOKED, this.cacheTtlMs)));
    return count;
  }
}
