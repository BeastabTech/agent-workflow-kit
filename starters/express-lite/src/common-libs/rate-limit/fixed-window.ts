/**
 * Fixed-window counter in memory: "at most N hits per key per window".
 *
 *   window 0-60s: hits 1..N allowed, hit N+1 refused until the window ends
 *   at 60s the count starts again from 0
 *
 * hit() is O(1). Old windows are removed every `sweepEvery` hits, so keys nobody uses again
 * (one-off addresses) do not fill memory. State is per process: with several copies of the API
 * behind a load balancer each copy counts alone. For one shared count, keep the same interface and
 * back it with Redis (INCR + PEXPIRE in one script).
 */
export interface HitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export class FixedWindowCounter {
  private readonly windows = new Map<string, { count: number; endsAt: number }>();
  private hits = 0;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly sweepEvery = 1000,
  ) {}

  hit(key: string, points: number, windowSec: number): HitResult {
    const now = this.now();
    if (++this.hits % this.sweepEvery === 0) this.sweep(now);
    let w = this.windows.get(key);
    if (!w || w.endsAt <= now) {
      w = { count: 0, endsAt: now + windowSec * 1000 };
      this.windows.set(key, w);
    }
    w.count += 1;
    return { allowed: w.count <= points, remaining: Math.max(0, points - w.count), retryAfterSec: (w.endsAt - now) / 1000 };
  }

  /** Number of keys held; for tests and a quick look in the debugger. */
  get size(): number {
    return this.windows.size;
  }

  private sweep(now: number): void {
    for (const [key, w] of this.windows) if (w.endsAt <= now) this.windows.delete(key);
  }
}
