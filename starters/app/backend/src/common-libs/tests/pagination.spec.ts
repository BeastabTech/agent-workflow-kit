import { clampLimit, decodeCursor, encodeCursor, toPage } from '../utils/pagination';

describe('clampLimit', () => {
  it('uses the default when nothing or rubbish is given', () => {
    expect(clampLimit(undefined)).toBe(20);
    expect(clampLimit('abc')).toBe(20);
  });
  it('keeps the value inside 1..100', () => {
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(5)).toBe(5);
    expect(clampLimit(1000)).toBe(100);
  });
});

describe('cursor', () => {
  const row = { id: 'b3c1', createdAt: new Date('2026-01-02T03:04:05.000Z') };

  it('round-trips a row position', () => {
    expect(decodeCursor(encodeCursor(row))).toEqual(row);
  });
  it('returns null for a missing or broken cursor instead of throwing', () => {
    expect(decodeCursor(undefined)).toBeNull();
    expect(decodeCursor('not-a-cursor')).toBeNull();
    expect(decodeCursor(Buffer.from('{"id":1}').toString('base64url'))).toBeNull();
  });
});

describe('toPage', () => {
  const rows = [1, 2, 3].map((n) => ({ id: `id${n}`, createdAt: new Date(2026, 0, n) }));

  it('drops the extra row and gives a cursor when there is a next page', () => {
    const page = toPage(rows, 2);
    expect(page.items).toHaveLength(2);
    expect(decodeCursor(page.nextCursor ?? undefined)).toEqual(rows[1]);
  });
  it('gives no cursor on the last page', () => {
    expect(toPage(rows, 3)).toEqual({ items: rows, nextCursor: null });
  });
});
