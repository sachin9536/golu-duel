/** Safety checks for the local-only dev seed. Pure, so they can be unit-tested. */

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function isLocalDatabaseUrl(databaseUrl: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(databaseUrl).hostname);
  } catch {
    return false;
  }
}

/** Returns a reason to refuse, or null when seeding weak dev accounts is allowed. */
export function devSeedRefusal(env: NodeJS.ProcessEnv): string | null {
  if (env.NODE_ENV === 'production') return 'NODE_ENV is production';
  const url = env.DATABASE_URL ?? '';
  if (url === '') return 'DATABASE_URL is not set';
  if (!isLocalDatabaseUrl(url)) return 'DATABASE_URL does not point at localhost';
  return null;
}
