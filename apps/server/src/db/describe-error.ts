/**
 * Drizzle wraps driver errors ("Failed query: ...") and hides the real reason in `cause`. Returns the
 * message and code of each link in the chain. Driver messages (SSL, auth, DNS, timeouts) never
 * contain the connection string or password.
 */
export function describeError(err: unknown): string {
  const parts: string[] = [];
  let current: unknown = err;
  for (let depth = 0; depth < 5 && current instanceof Error; depth++) {
    const code = (current as { code?: unknown }).code;
    const message = current.message.split('\n')[0] ?? '';
    parts.push(typeof code === 'string' ? `${message} [${code}]` : message);
    current = current.cause;
  }
  return parts.length > 0 ? parts.join(' <- caused by: ') : 'unknown error';
}
