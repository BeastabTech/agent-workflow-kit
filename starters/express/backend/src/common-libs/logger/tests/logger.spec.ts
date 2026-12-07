import { createLogger, redact } from '../logger';

describe('logger', () => {
  it('writes one line with time, level, area, message and meta', () => {
    const lines: string[] = [];
    createLogger('Notes', 'info', (l) => lines.push(l)).info('note created', { id: 7 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z INFO  \[Notes\] note created \{"id":7\}$/);
  });

  it('skips lines below the level', () => {
    const lines: string[] = [];
    const log = createLogger('X', 'warn', (l) => lines.push(l));
    log.debug('a');
    log.info('b');
    log.warn('c');
    expect(lines).toHaveLength(1);
  });

  it('hides secrets at any depth, keeps the rest', () => {
    expect(redact({ email: 'a@b.c', token: 'abc', nested: { Authorization: 'Bearer x', list: [{ password: 'p' }] } })).toEqual({
      email: 'a@b.c',
      token: '[REDACTED]',
      nested: { Authorization: '[REDACTED]', list: [{ password: '[REDACTED]' }] },
    });
  });

  it('prints errors with their stack and survives loops', () => {
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(redact({ error: new Error('boom') })).toEqual({ error: expect.stringContaining('Error: boom') });
    expect(redact(loop)).toEqual({ self: '[Circular]' });
  });
});
