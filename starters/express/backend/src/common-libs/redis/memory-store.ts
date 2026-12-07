/** One value in memory. expiresAt null = never expires. */
export interface Entry {
  value: string;
  expiresAt: number | null;
}

/**
 * The in-memory side of KvService: a Map with expiry. Used when there is no Redis, and while
 * Redis is down. It also remembers which keys were deleted, so KvService can repeat those deletes
 * in Redis when Redis is back (`trackDeletes`, on only when Redis is configured).
 */
export class MemoryStore {
  private readonly map = new Map<string, Entry>();
  private readonly deleted = new Set<string>();
  private writes = 0;

  constructor(private readonly now: () => number, private readonly trackDeletes: boolean) {}

  /** The entry, unless it has expired (an expired entry is removed when it is looked at). */
  live(key: string): Entry | undefined {
    const entry = this.map.get(key);
    if (entry?.expiresAt && entry.expiresAt <= this.now()) {
      this.map.delete(key);
      return undefined;
    }
    return entry;
  }

  /** Every 1000 writes, drop what has expired: keys nobody reads again must not pile up. */
  set(key: string, entry: Entry): void {
    this.map.set(key, entry);
    this.deleted.delete(key);
    if (++this.writes % 1000 !== 0) return;
    for (const [k, e] of this.map) if (e.expiresAt && e.expiresAt <= this.now()) this.map.delete(k);
  }

  /** true = there was a live value. */
  delete(key: string): boolean {
    const existed = Boolean(this.live(key));
    this.map.delete(key);
    if (this.trackDeletes) this.deleted.add(key);
    return existed;
  }

  /** What to copy to Redis: keys deleted here, and the entries still alive. */
  changes(): { deleted: string[]; live: [string, Entry][] } {
    const live = [...this.map.keys()].map((key) => [key, this.live(key)] as [string, Entry | undefined]).filter((pair): pair is [string, Entry] => Boolean(pair[1]));
    return { deleted: [...this.deleted], live };
  }

  /** Entries held, expired ones not yet dropped included. */
  get size(): number {
    return this.map.size;
  }

  clear(): void {
    this.map.clear();
    this.deleted.clear();
  }
}
