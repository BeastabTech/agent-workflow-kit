import { PrismaService } from '../../prisma';

type Row = Record<string, unknown>;

/** The outbox table as an array, behind the Prisma calls the mail code makes. */
export function fakeOutbox() {
  const rows: Row[] = [];
  const match = (row: Row, where: Row) =>
    Object.entries(where).every(([k, want]) => {
      if (want && typeof want === 'object' && 'lte' in want) return (row[k] as Date) <= (want as { lte: Date }).lte;
      if (want && typeof want === 'object' && 'lt' in want) return row[k] !== null && (row[k] as Date) < (want as { lt: Date }).lt;
      return row[k] === want;
    });
  const mailOutbox = {
    create: jest.fn(async ({ data }: { data: Row }) => {
      const row = { id: `m${rows.length + 1}`, status: 'PENDING', attempts: 0, nextAttemptAt: new Date(), lockedAt: null, lastError: null, createdAt: new Date(), sentAt: null, ...data };
      rows.push(row);
      return row;
    }),
    findMany: jest.fn(async ({ where, take }: { where: Row; take: number }) => rows.filter((r) => match(r, where)).slice(0, take)),
    findUniqueOrThrow: jest.fn(async ({ where }: { where: Row }) => rows.find((r) => r.id === where.id) as Row),
    update: jest.fn(async ({ where, data }: { where: Row; data: Row }) => Object.assign(rows.find((r) => r.id === where.id) as Row, data)),
    updateMany: jest.fn(async ({ where, data }: { where: Row; data: Row }) => {
      const hit = rows.filter((r) => match(r, where));
      hit.forEach((r) => Object.assign(r, data));
      return { count: hit.length };
    }),
  };
  return { prisma: { mailOutbox } as unknown as PrismaService, mailOutbox, rows };
}
