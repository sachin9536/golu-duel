import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupTestDb, type TestDb } from './helpers/db.js';

let t: TestDb;
beforeAll(async () => {
  t = await setupTestDb();
});
afterAll(async () => {
  await t.close();
});
beforeEach(async () => {
  await t.truncateAll();
});

const insertUser = (slot: number, username: string) =>
  t.pool.query('insert into users (slot, username, password_hash) values ($1, $2, $3)', [
    slot,
    username,
    'hash',
  ]);

describe('database constraints', () => {
  it('enables row level security (no policies) on every public table', async () => {
    const res = await t.pool.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'",
    );
    expect(res.rows.length).toBeGreaterThanOrEqual(8);
    for (const row of res.rows)
      expect({ table: row.relname, rls: row.relrowsecurity }).toEqual({
        table: row.relname,
        rls: true,
      });
    const policies = await t.pool.query("select 1 from pg_policies where schemaname = 'public'");
    expect(policies.rowCount).toBe(0);
  });

  it('applies migrations on an empty database', async () => {
    const res = await t.pool.query<{ table_name: string }>(
      "select table_name from information_schema.tables where table_schema = 'public'",
    );
    const names = res.rows.map((r) => r.table_name);
    for (const n of [
      'users',
      'player_profiles',
      'session',
      'matches',
      'match_players',
      'match_rounds',
      'match_events',
      'player_taunts',
    ]) {
      expect(names).toContain(n);
    }
  });

  it('rejects slot 3 and duplicate slots', async () => {
    await expect(insertUser(3, 'carol')).rejects.toThrow(/users_slot_check/);
    await insertUser(1, 'alice');
    await expect(insertUser(1, 'alice2')).rejects.toThrow(/duplicate key/);
    await insertUser(2, 'bobby');
  });

  it('rejects non-lowercase, short and malformed usernames', async () => {
    await expect(insertUser(1, 'Alice')).rejects.toThrow(/users_username_(lower|format)_check/);
    await expect(insertUser(1, 'ab')).rejects.toThrow(/username_length_check/);
    await expect(insertUser(1, 'bad-name')).rejects.toThrow(/username_format_check/);
  });

  it('allows at most one open match', async () => {
    await insertUser(1, 'alice');
    const { rows } = await t.pool.query<{ id: string }>('select id from users limit 1');
    const uid = rows[0]?.id;
    const insertMatch = (status: string) =>
      t.pool.query(
        "insert into matches (status, player_one_id, rules_version) values ($1, $2, 'v1')",
        [status, uid],
      );
    await insertMatch('setup');
    await expect(insertMatch('setup')).rejects.toThrow(/matches_one_open_idx/);
    await expect(insertMatch('active')).rejects.toThrow(/matches_one_open_idx/);
    await insertMatch('completed');
    await t.pool.query("update matches set status = 'completed' where status = 'setup'");
    await insertMatch('active');
  });
});
