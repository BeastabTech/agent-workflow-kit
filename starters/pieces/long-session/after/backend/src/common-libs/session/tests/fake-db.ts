import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma';
import { KvService } from '../../redis';
import { SessionService } from '..';
import { fakeConfig } from '../../constants/tests/fake-config';

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

/** `where` as these specs use it: equal values, `null`, `{ in: [...] }`, `{ not: value }` and `{ gt: date }`. */
const matches = (row: Row, where: Where = {}) =>
  Object.entries(where).every(([key, want]) => {
    if (want && typeof want === 'object' && 'in' in want) return (want as { in: unknown[] }).in.includes(row[key]);
    if (want && typeof want === 'object' && 'not' in want) return row[key] !== (want as { not: unknown }).not;
    if (want && typeof want === 'object' && 'gt' in want) return (row[key] as Date) > (want as { gt: Date }).gt;
    return (row[key] ?? null) === (want ?? null);
  });

/**
 * A stand-in for the database in unit specs: two arrays behind the Prisma calls the auth code
 * makes. The real SessionService and KvService (in memory) run on top of it, so a spec exercises
 * the real rules and only the storage is fake. `clock.now` is the time KvService sees.
 */
export function fakeDb(config: ConfigService = fakeConfig({ 'redis.url': '' })) {
  const users: Row[] = [];
  const sessions: Row[] = [];
  const clock = { now: 1_000 };
  let tick = 0; // rows created in the same millisecond still get different times

  const user = {
    findUnique: jest.fn(async ({ where }: { where: Where }) => users.find((u) => matches(u, where)) ?? null),
    create: jest.fn(async ({ data }: { data: Row }) => {
      const row = { id: `u${users.length + 1}`, isActive: true, createdAt: new Date(), updatedAt: new Date(), ...data };
      users.push(row);
      return row;
    }),
    update: jest.fn(async ({ where, data }: { where: Where; data: Row }) => Object.assign(users.find((u) => matches(u, where)) as Row, data)),
  };
  const session = {
    create: jest.fn(async ({ data }: { data: Row }) => {
      const at = new Date(Date.now() + tick++);
      sessions.push({ revokedAt: null, createdAt: at, lastActiveAt: at, ...data });
    }),
    findFirst: jest.fn(async ({ where }: { where: Where }) => sessions.find((s) => matches(s, where)) ?? null),
    findMany: jest.fn(async ({ where, skip = 0 }: { where: Where; skip?: number }) =>
      sessions
        .filter((s) => matches(s, where))
        .sort((a, b) => (b.lastActiveAt as Date).getTime() - (a.lastActiveAt as Date).getTime())
        .slice(skip),
    ),
    updateMany: jest.fn(async ({ where, data }: { where: Where; data: Row }) => {
      const hit = sessions.filter((s) => matches(s, where));
      hit.forEach((s) => Object.assign(s, data));
      return { count: hit.length };
    }),
  };

  const prisma = { user, session } as unknown as PrismaService;
  const kvService = new KvService(config, () => clock.now);
  return { prisma, kvService, sessionService: new SessionService(prisma, kvService, config), user, session, users, sessions, clock, config };
}
