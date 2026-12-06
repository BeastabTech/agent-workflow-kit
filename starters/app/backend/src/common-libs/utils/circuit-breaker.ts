/**
 * Circuit breaker: stop calling something that keeps failing, so a broken dependency (payment
 * provider, email service, another API) does not make every request wait for a timeout.
 *
 *   closed     normal: calls go through. Failures are counted; a success resets the count.
 *   open       too many failures in a row: calls fail at once with CircuitOpenError, the
 *              dependency is not touched. Lasts `resetAfterMs`.
 *   half-open  after that time: one trial call is let through. Success closes the circuit,
 *              failure opens it again for another `resetAfterMs`.
 *
 * Use one breaker per dependency, created once (a field of the service that calls it):
 *   private readonly breaker = new CircuitBreaker({ name: 'email', failureThreshold: 5, resetAfterMs: 30_000 });
 *   await this.breaker.exec(() => this.http.post(...));
 *
 * State is kept in memory, so each copy of the API has its own. That is the usual choice: each
 * copy finds out by itself, and nothing else can break.
 */
export type CircuitState = 'closed' | 'open' | 'half-open';

export interface CircuitBreakerOptions {
  /** For error messages and logs. */
  name: string;
  /** Failures in a row that open the circuit. */
  failureThreshold: number;
  /** How long the circuit stays open before one trial call is allowed. */
  resetAfterMs: number;
  /** Tests pass their own clock. */
  now?: () => number;
}

/** Thrown instead of calling the dependency while the circuit is open. `retryAfterMs` says when a trial will be allowed. */
export class CircuitOpenError extends Error {
  constructor(name: string, public readonly retryAfterMs: number) {
    super(`${name} is unavailable (circuit open). Try again in ${Math.ceil(retryAfterMs / 1000)}s.`);
    this.name = 'CircuitOpenError';
  }
}

export class CircuitBreaker {
  private failures = 0;
  private openedAt: number | null = null;
  private trialRunning = false;
  private readonly now: () => number;

  constructor(private readonly options: CircuitBreakerOptions) {
    this.now = options.now ?? Date.now;
  }

  get state(): CircuitState {
    if (this.openedAt === null) return 'closed';
    return this.now() - this.openedAt >= this.options.resetAfterMs ? 'half-open' : 'open';
  }

  async exec<T>(fn: () => Promise<T>): Promise<T> {
    const state = this.state;
    if (state === 'open') throw new CircuitOpenError(this.options.name, this.options.resetAfterMs - (this.now() - (this.openedAt as number)));
    // Half-open lets exactly one call test the dependency; the others still fail fast.
    if (state === 'half-open' && this.trialRunning) throw new CircuitOpenError(this.options.name, 0);

    if (state === 'half-open') this.trialRunning = true;
    try {
      const result = await fn();
      this.failures = 0;
      this.openedAt = null;
      return result;
    } catch (error) {
      this.failures += 1;
      // A failed trial opens it again at once; otherwise it opens when the threshold is reached.
      if (state === 'half-open' || this.failures >= this.options.failureThreshold) this.openedAt = this.now();
      throw error;
    } finally {
      this.trialRunning = false;
    }
  }
}
