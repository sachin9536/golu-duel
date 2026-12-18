import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type pg from 'pg';

/** Walks up from this file until a `drizzle/meta/_journal.json` is found (works from src and dist). */
export function resolveMigrationsFolder(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i++) {
    const candidate = path.join(dir, 'drizzle');
    if (existsSync(path.join(candidate, 'meta', '_journal.json'))) return candidate;
    dir = path.dirname(dir);
  }
  throw new Error('Could not locate the drizzle migrations folder');
}

export async function runMigrations(pool: pg.Pool, migrationsFolder?: string): Promise<void> {
  await migrate(drizzle(pool), { migrationsFolder: migrationsFolder ?? resolveMigrationsFolder() });
}
