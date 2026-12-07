import { CallHandler, ConflictException, ExecutionContext, UnprocessableEntityException } from '@nestjs/common';
import { Subject, lastValueFrom, of, throwError } from 'rxjs';
import { IdempotencyInterceptor } from '..';
import { KvService } from '../../redis';
import { fakeConfig } from '../../constants/tests/fake-config';

function setup() {
  let now = 1_000;
  const config = fakeConfig({ 'redis.url': '' });
  const kv = new KvService(config, () => now);
  const interceptor = new IdempotencyInterceptor(kv, config);
  const call = (opts: { key?: string; body?: unknown; userId?: string; handler: CallHandler }) => {
    const headers: Record<string, string> = {};
    const req = { headers: opts.key ? { 'idempotency-key': opts.key } : {}, method: 'POST', route: { path: '/v1/users' }, url: '/v1/users', user: { userId: opts.userId ?? 'u1' }, body: opts.body ?? { a: 1 } };
    const ctx = { switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ setHeader: (k: string, v: string) => (headers[k] = v) }) }) } as unknown as ExecutionContext;
    return { result: lastValueFrom(interceptor.intercept(ctx, opts.handler)), headers };
  };
  return { call, advance: (ms: number) => (now += ms) };
}
const handler = (value: unknown) => {
  const fn = jest.fn(() => of(value));
  return { handle: fn } as CallHandler & { handle: jest.Mock };
};

describe('IdempotencyInterceptor', () => {
  it('without the header the route behaves as usual, every time', async () => {
    const { call } = setup();
    const h = handler('x');
    await call({ handler: h }).result;
    await call({ handler: h }).result;
    expect(h.handle).toHaveBeenCalledTimes(2);
  });
  it('a repeat with the same key gets the first answer and does not run the handler again', async () => {
    const { call } = setup();
    const first = handler({ id: 1 });
    const second = handler({ id: 2 });
    expect(await call({ key: 'k1', handler: first }).result).toEqual({ id: 1 });
    const repeat = call({ key: 'k1', handler: second });
    expect(await repeat.result).toEqual({ id: 1 });
    expect(repeat.headers['Idempotent-Replayed']).toBe('true');
    expect(second.handle).not.toHaveBeenCalled();
  });
  it('the same key with a different body is refused with 422', async () => {
    const { call } = setup();
    await call({ key: 'k1', body: { a: 1 }, handler: handler('x') }).result;
    await expect(call({ key: 'k1', body: { a: 2 }, handler: handler('y') }).result).rejects.toBeInstanceOf(UnprocessableEntityException);
  });
  it('a repeat while the first is still running is refused with 409', async () => {
    const { call } = setup();
    const slow = new Subject<string>();
    const first = call({ key: 'k1', handler: { handle: () => slow } });
    await new Promise((r) => setImmediate(r)); // let the first one claim the key
    await expect(call({ key: 'k1', handler: handler('y') }).result).rejects.toBeInstanceOf(ConflictException);
    slow.next('done');
    slow.complete();
    expect(await first.result).toBe('done');
  });
  it('a failed request is not stored: the client may try again with the same key', async () => {
    const { call } = setup();
    await expect(call({ key: 'k1', handler: { handle: () => throwError(() => new Error('boom')) } }).result).rejects.toThrow('boom');
    const retry = handler('ok');
    expect(await call({ key: 'k1', handler: retry }).result).toBe('ok');
    expect(retry.handle).toHaveBeenCalledTimes(1);
  });
  it('keys belong to one user: another user with the same key runs their own request', async () => {
    const { call } = setup();
    await call({ key: 'k1', userId: 'u1', handler: handler('first') }).result;
    const other = handler('second');
    expect(await call({ key: 'k1', userId: 'u2', handler: other }).result).toBe('second');
  });
  it('the stored answer is forgotten after 24 hours', async () => {
    const { call, advance } = setup();
    await call({ key: 'k1', handler: handler('first') }).result;
    advance(24 * 60 * 60 * 1000 + 1);
    expect(await call({ key: 'k1', handler: handler('again') }).result).toBe('again');
  });
});
