import { describe, expect, it } from 'vitest';
import { devSeedRefusal, isLocalDatabaseUrl } from '../src/scripts/seed-dev-guard.js';

describe('dev seed guard', () => {
  it('allows only local databases outside production', () => {
    expect(
      devSeedRefusal({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgres://u:p@127.0.0.1:5432/golu_duel',
      }),
    ).toBeNull();
    expect(devSeedRefusal({ DATABASE_URL: 'postgres://u:p@localhost/golu_duel' })).toBeNull();
  });

  it('refuses production, remote hosts and missing URLs', () => {
    expect(
      devSeedRefusal({ NODE_ENV: 'production', DATABASE_URL: 'postgres://u:p@127.0.0.1/x' }),
    ).toMatch(/production/);
    expect(
      devSeedRefusal({ DATABASE_URL: 'postgres://u:p@db.abc.supabase.co:5432/postgres' }),
    ).toMatch(/localhost/);
    expect(devSeedRefusal({})).toMatch(/not set/);
    expect(isLocalDatabaseUrl('not a url')).toBe(false);
    expect(isLocalDatabaseUrl('postgres://u:p@localhost.evil.com/x')).toBe(false);
  });
});
