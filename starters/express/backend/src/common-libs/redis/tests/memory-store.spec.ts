import { MemoryStore } from '../memory-store';

describe('MemoryStore', () => {
  let now = 1_000;
  const store = (trackDeletes = true) => new MemoryStore(() => now, trackDeletes);
  beforeEach(() => (now = 1_000));

  it('a value with an expiry is gone after that time', () => {
    const m = store();
    m.set('a', { value: '1', expiresAt: now + 100 });
    expect(m.live('a')?.value).toBe('1');
    now += 100;
    expect(m.live('a')).toBeUndefined();
  });
  it('delete says whether there was a live value', () => {
    const m = store();
    m.set('a', { value: '1', expiresAt: null });
    expect(m.delete('a')).toBe(true);
    expect(m.delete('a')).toBe(false);
  });
  it('changes: deleted keys and live entries, so Redis can be brought up to date', () => {
    const m = store();
    m.set('keep', { value: '1', expiresAt: null });
    m.set('old', { value: '1', expiresAt: now + 10 });
    m.set('gone', { value: '1', expiresAt: null });
    m.delete('gone');
    now += 10;
    expect(m.changes()).toEqual({ deleted: ['gone'], live: [['keep', { value: '1', expiresAt: null }]] });
  });
  it('a key written again after a delete is no longer listed as deleted', () => {
    const m = store();
    m.delete('k');
    m.set('k', { value: '2', expiresAt: null });
    expect(m.changes().deleted).toEqual([]);
  });
  it('without Redis nothing needs copying, so deletes are not remembered', () => {
    const m = store(false);
    m.set('k', { value: '1', expiresAt: null });
    m.delete('k');
    expect(m.changes().deleted).toEqual([]);
  });
  it('expired keys that nobody reads again are dropped every 1000 writes, so memory does not grow for ever', () => {
    const m = store();
    for (let i = 0; i < 999; i++) m.set(`short-${i}`, { value: 'x', expiresAt: now + 10 });
    expect(m.size).toBe(999);
    now += 11;
    m.set('the-1000th-write', { value: 'x', expiresAt: null });
    expect(m.size).toBe(1);
  });
  it('clear empties both lists', () => {
    const m = store();
    m.set('a', { value: '1', expiresAt: null });
    m.delete('b');
    m.clear();
    expect(m.changes()).toEqual({ deleted: [], live: [] });
  });
});
