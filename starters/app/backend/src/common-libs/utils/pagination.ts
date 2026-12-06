import constants from '../constants';

/**
 * Keyset ("cursor") pagination. Instead of "skip 40 rows", the client sends where the last page
 * ended: "rows older than this one". The database jumps there by index, and rows added or deleted
 * while someone is paging do not cause repeats or gaps, which OFFSET cannot promise.
 */
export interface Position {
  id: string;
  createdAt: Date;
}

/** Any input to a safe page size. */
export function clampLimit(value: unknown): number {
  const { defaultLimit, maxLimit } = constants().pagination;
  const n = Number(value);
  if (!Number.isFinite(n)) return defaultLimit;
  return Math.min(maxLimit, Math.max(1, Math.floor(n)));
}

/** The cursor is opaque to clients: base64url of the last row's position. */
export function encodeCursor(row: Position): string {
  return Buffer.from(JSON.stringify({ id: row.id, createdAt: row.createdAt.toISOString() })).toString('base64url');
}

/** A cursor comes from the client, so it may be anything. Bad input is "no cursor", never an error. */
export function decodeCursor(cursor: string | undefined): Position | null {
  if (!cursor) return null;
  try {
    const { id, createdAt } = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const date = new Date(createdAt);
    if (typeof id !== 'string' || Number.isNaN(date.getTime())) return null;
    return { id, createdAt: date };
  } catch {
    return null;
  }
}

/**
 * The query asks for limit + 1 rows. The extra row is never returned: its presence only says
 * "there is a next page", which saves a second COUNT query.
 */
export function toPage<T extends Position>(rows: T[], limit: number): { items: T[]; nextCursor: string | null } {
  if (rows.length <= limit) return { items: rows, nextCursor: null };
  const items = rows.slice(0, limit);
  return { items, nextCursor: encodeCursor(items[items.length - 1]) };
}
