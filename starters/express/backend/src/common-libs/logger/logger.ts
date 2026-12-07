/**
 * A small logger: one readable line per event, so you can follow a request in the terminal.
 *   2026-01-01T10:00:00.000Z INFO  [Http] GET /v1/health 200 2ms {"requestId":"4f1c..."}
 *
 * Values under secret-looking keys (token, password, secret, authorization, cookie, api key) are
 * replaced with [REDACTED] at any depth, so a login token never lands in a log file. Errors are
 * printed with their stack. Lines below LOG_LEVEL are skipped.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type Logger = Record<LogLevel, (message: string, meta?: Record<string, unknown>) => void>;

const ORDER: LogLevel[] = ['debug', 'info', 'warn', 'error'];
const SECRET_KEY = /token|password|passwd|secret|authorization|cookie|api[-_]?key/i;

/** A copy of `value` that is safe to print: secrets hidden, errors as text, loops cut. */
export function redact(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value instanceof Error) return value.stack ?? `${value.name}: ${value.message}`;
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, SECRET_KEY.test(k) ? '[REDACTED]' : redact(v, seen)]));
}

/**
 * `write` is where lines go (default: stdout, stderr for warn and error). Tests pass their own.
 * One logger per area: createLogger('Notes', config.log.level).
 */
export function createLogger(name: string, level: LogLevel = 'info', write?: (line: string, level: LogLevel) => void): Logger {
  const min = ORDER.indexOf(level);
  const out = write ?? ((line: string, l: LogLevel) => (l === 'warn' || l === 'error' ? process.stderr : process.stdout).write(`${line}\n`));
  const log = (l: LogLevel) => (message: string, meta?: Record<string, unknown>) => {
    if (ORDER.indexOf(l) < min) return;
    const extra = meta && Object.keys(meta).length ? ` ${JSON.stringify(redact(meta))}` : '';
    out(`${new Date().toISOString()} ${l.toUpperCase().padEnd(5)} [${name}] ${message}${extra}`, l);
  };
  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}
