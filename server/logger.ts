/* Minimal structured logger with localized-safe output. */
type Level = 'debug' | 'info' | 'warn' | 'error';

function fmt(level: Level, scope: string, msg: string, extra?: unknown) {
  const ts = new Date().toISOString();
  const line = `[${ts}] [${level.toUpperCase()}] [${scope}] ${msg}`;
  if (extra !== undefined) {
    if (level === 'error') console.error(line, extra);
    else if (level === 'warn') console.warn(line, extra);
    else console.log(line, extra);
  } else {
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.log(line);
  }
}

export function createLogger(scope: string) {
  return {
    debug: (msg: string, extra?: unknown) => (process.env.DEBUG ? fmt('debug', scope, msg, extra) : void 0),
    info: (msg: string, extra?: unknown) => fmt('info', scope, msg, extra),
    warn: (msg: string, extra?: unknown) => fmt('warn', scope, msg, extra),
    error: (msg: string, extra?: unknown) => fmt('error', scope, msg, extra),
  };
}
