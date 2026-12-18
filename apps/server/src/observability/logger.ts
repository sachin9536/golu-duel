/** Tiny structured logger. Callers must never pass secrets, cookies, session ids or URLs with credentials. */
type Level = 'info' | 'warn' | 'error';

function emit(level: Level, msg: string, fields?: Record<string, unknown>): void {
  if (process.env.NODE_ENV === 'test') return;
  if (process.env.NODE_ENV === 'production') {
    const line = JSON.stringify({ level, time: new Date().toISOString(), msg, ...fields });
    if (level === 'error') console.error(line);
    else if (level === 'warn') console.warn(line);
    else console.info(line);
    return;
  }
  const extra = fields ? ` ${JSON.stringify(fields)}` : '';
  const line = `[golu-duel] ${level} ${msg}${extra}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}

export const logger = {
  info: (msg: string, fields?: Record<string, unknown>): void => {
    emit('info', msg, fields);
  },
  warn: (msg: string, fields?: Record<string, unknown>): void => {
    emit('warn', msg, fields);
  },
  error: (msg: string, fields?: Record<string, unknown>): void => {
    emit('error', msg, fields);
  },
};
