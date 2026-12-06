import { CircuitBreaker, CircuitOpenError } from '../utils/circuit-breaker';

function setup() {
  let now = 0;
  const breaker = new CircuitBreaker({ name: 'email', failureThreshold: 3, resetAfterMs: 1000, now: () => now });
  const fail = () => breaker.exec(() => Promise.reject(new Error('down'))).catch((e) => e);
  const ok = () => breaker.exec(() => Promise.resolve('ok'));
  return { breaker, fail, ok, advance: (ms: number) => (now += ms) };
}

describe('CircuitBreaker', () => {
  it('passes calls through and returns their result while closed', async () => {
    const { breaker, ok } = setup();
    expect(await ok()).toBe('ok');
    expect(breaker.state).toBe('closed');
  });
  it('gives the caller the real error while it is still counting', async () => {
    const { breaker, fail } = setup();
    expect((await fail()).message).toBe('down');
    expect(breaker.state).toBe('closed');
  });
  it('a success resets the count, so failures must be in a row', async () => {
    const { breaker, fail, ok } = setup();
    await fail();
    await fail();
    await ok();
    await fail();
    await fail();
    expect(breaker.state).toBe('closed');
  });
  it('opens after the threshold and then fails fast without calling the dependency', async () => {
    const { breaker, fail } = setup();
    await fail();
    await fail();
    await fail();
    expect(breaker.state).toBe('open');
    const dependency = jest.fn(() => Promise.resolve('ok'));
    const error = await breaker.exec(dependency).catch((e) => e);
    expect(error).toBeInstanceOf(CircuitOpenError);
    expect(error.retryAfterMs).toBe(1000);
    expect(dependency).not.toHaveBeenCalled();
  });
  it('after the wait, one trial call is allowed: success closes the circuit', async () => {
    const { breaker, fail, ok, advance } = setup();
    await fail();
    await fail();
    await fail();
    advance(1000);
    expect(breaker.state).toBe('half-open');
    expect(await ok()).toBe('ok');
    expect(breaker.state).toBe('closed');
  });
  it('a failed trial opens it again for the full wait', async () => {
    const { breaker, fail, advance } = setup();
    await fail();
    await fail();
    await fail();
    advance(1000);
    expect((await fail()).message).toBe('down');
    expect(breaker.state).toBe('open');
    advance(999);
    expect(await fail()).toBeInstanceOf(CircuitOpenError);
  });
  it('only one trial runs at a time; others fail fast until it finishes', async () => {
    const { breaker, fail, advance } = setup();
    await fail();
    await fail();
    await fail();
    advance(1000);
    let finish: (v: string) => void = () => undefined;
    const trial = breaker.exec(() => new Promise<string>((resolve) => (finish = resolve)));
    await expect(breaker.exec(() => Promise.resolve('second'))).rejects.toBeInstanceOf(CircuitOpenError);
    finish('first');
    expect(await trial).toBe('first');
    expect(breaker.state).toBe('closed');
  });
});
