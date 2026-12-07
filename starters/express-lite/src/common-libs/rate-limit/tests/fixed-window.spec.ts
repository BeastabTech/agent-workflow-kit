import { FixedWindowCounter } from '../fixed-window';

describe('FixedWindowCounter', () => {
  it('allows N hits in a window, refuses the next, and starts again when the window ends', () => {
    let t = 0;
    const c = new FixedWindowCounter(() => t);
    expect([1, 2, 3].map(() => c.hit('ip1', 2, 60).allowed)).toEqual([true, true, false]);
    t = 30_000;
    expect(c.hit('ip1', 2, 60)).toEqual({ allowed: false, remaining: 0, retryAfterSec: 30 });
    t = 60_000;
    expect(c.hit('ip1', 2, 60).allowed).toBe(true);
  });

  it('counts each key alone', () => {
    const c = new FixedWindowCounter(() => 0);
    c.hit('a', 1, 60);
    expect(c.hit('b', 1, 60).allowed).toBe(true);
    expect(c.hit('a', 1, 60).allowed).toBe(false);
  });

  it('removes finished windows so one-off keys do not fill memory', () => {
    let t = 0;
    const c = new FixedWindowCounter(() => t, 3);
    c.hit('a', 5, 1);
    c.hit('b', 5, 1);
    t = 5_000;
    c.hit('c', 5, 1); // third hit: sweep runs first
    expect(c.size).toBe(1);
  });
});
