import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  AccountError,
  buildProvisionSql,
  listAccounts,
  provisionAccount,
  renameDisplay,
  setEnabled,
  setPassword,
} from '../src/auth/accounts.js';
import {
  PASSWORD_ONE,
  PASSWORD_TWO,
  TEST_ORIGIN,
  buildTestApp,
  provisionBoth,
} from './helpers/app.js';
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
  await provisionBoth(t);
});

const sessions = async (): Promise<number> =>
  Number((await t.pool.query<{ c: string }>('select count(*) as c from session')).rows[0]?.c);

async function loginBoth(): Promise<{ app: ReturnType<typeof buildTestApp>['app'] }> {
  const { app } = buildTestApp(t);
  for (const [u, p] of [
    ['alice', PASSWORD_ONE],
    ['bob_2', PASSWORD_TWO],
  ] as const) {
    const r = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: u, password: p });
    expect(r.status).toBe(200);
  }
  expect(await sessions()).toBe(2);
  return { app };
}

describe('accounts core', () => {
  it('lists two accounts without hashes', async () => {
    const rows = await listAccounts(t.db);
    expect(rows.map((r) => r.slot)).toEqual([1, 2]);
    expect(rows[0]).toMatchObject({ username: 'alice', displayName: 'Alice A', isEnabled: true });
    expect(JSON.stringify(rows)).not.toContain('argon2');
  });

  it('refuses slot 3 and an occupied slot without replace', async () => {
    const base = { username: 'carol', displayName: 'C', password: 'long enough password' };
    await expect(provisionAccount(t.db, { ...base, slot: 3 })).rejects.toMatchObject({
      code: 'invalid_slot',
    });
    await expect(provisionAccount(t.db, { ...base, slot: 1 })).rejects.toMatchObject({
      code: 'slot_occupied',
    });
    await expect(
      provisionAccount(t.db, { ...base, username: 'bob_2', slot: 1, replaceExisting: true }),
    ).rejects.toMatchObject({ code: 'username_taken' });
  });

  it('replacing a slot swaps credentials and signs the old user out', async () => {
    const { app } = await loginBoth();
    await provisionAccount(t.db, {
      slot: 1,
      username: 'carol',
      displayName: 'Carol',
      password: 'another long password',
      replaceExisting: true,
    });
    expect(await sessions()).toBe(1);
    const old = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'alice', password: PASSWORD_ONE });
    expect(old.status).toBe(401);
    const fresh = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'carol', password: 'another long password' });
    expect(fresh.status).toBe(200);
  });

  it('rejects short passwords', async () => {
    await expect(setPassword(t.db, 'alice', 'short')).rejects.toBeInstanceOf(AccountError);
    await expect(
      provisionAccount(t.db, {
        slot: 1,
        username: 'zed_zed',
        displayName: 'Z',
        password: 'short',
        replaceExisting: true,
      }),
    ).rejects.toMatchObject({ code: 'weak_password' });
  });

  it("set-password invalidates only that user's sessions and changes the password", async () => {
    const { app } = await loginBoth();
    await setPassword(t.db, 'alice', 'brand new password 99');
    expect(await sessions()).toBe(1);
    const old = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'alice', password: PASSWORD_ONE });
    expect(old.status).toBe(401);
    const fresh = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'alice', password: 'brand new password 99' });
    expect(fresh.status).toBe(200);
  });

  it('disable invalidates sessions and blocks login; enable restores', async () => {
    const { app } = await loginBoth();
    await setEnabled(t.db, 'bob_2', false);
    expect(await sessions()).toBe(1);
    const blocked = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'bob_2', password: PASSWORD_TWO });
    expect(blocked.status).toBe(401);
    await setEnabled(t.db, 'bob_2', true);
    const ok = await request(app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'bob_2', password: PASSWORD_TWO });
    expect(ok.status).toBe(200);
  });

  it('renames display names and reports unknown users', async () => {
    await renameDisplay(t.db, 'alice', 'Alicia');
    expect((await listAccounts(t.db))[0]?.displayName).toBe('Alicia');
    await expect(setEnabled(t.db, 'ghost', false)).rejects.toMatchObject({ code: 'not_found' });
    await expect(renameDisplay(t.db, 'alice', '')).rejects.toMatchObject({
      code: 'invalid_display_name',
    });
  });
});

describe('buildProvisionSql (paste-into-SQL-editor provisioning)', () => {
  it('provisions both slots that can log in, and never contains the plaintext password', async () => {
    await t.truncateAll();
    const p1 = 'first-player-pass';
    const p2 = "second player's pass";
    const s1 = await buildProvisionSql({
      slot: 1,
      username: 'Golu',
      displayName: 'Golu',
      password: p1,
    });
    const s2 = await buildProvisionSql({
      slot: 2,
      username: 'golukaBhataar',
      displayName: "Golu's Bhataar",
      password: p2,
    });
    expect(s1).not.toContain(p1);
    expect(s2).not.toContain(p2);
    await t.pool.query(`BEGIN;\n${s1}\n${s2}\nCOMMIT;`);
    const rows = await listAccounts(t.db);
    expect(rows.map((r) => [r.slot, r.username, r.displayName])).toEqual([
      [1, 'golu', 'Golu'],
      [2, 'golukabhataar', "Golu's Bhataar"],
    ]);
    const { app } = buildTestApp(t);
    for (const [username, password] of [
      ['golu', p1],
      ['GolukaBhataar', p2],
    ] as const) {
      const res = await request(app)
        .post('/api/auth/login')
        .set('Origin', TEST_ORIGIN)
        .send({ username, password });
      expect(res.status).toBe(200);
    }
    // Re-running replaces the slot (new password works, old sessions are signed out).
    const s1b = await buildProvisionSql({
      slot: 1,
      username: 'golu',
      displayName: 'Golu',
      password: 'replacement-pass-1',
    });
    await t.pool.query(s1b);
    const again = await request(buildTestApp(t).app)
      .post('/api/auth/login')
      .set('Origin', TEST_ORIGIN)
      .send({ username: 'golu', password: 'replacement-pass-1' });
    expect(again.status).toBe(200);
  });

  it('applies the same validation as provisioning', async () => {
    await expect(
      buildProvisionSql({
        slot: 3,
        username: 'golu',
        displayName: 'G',
        password: 'long-enough-pass',
      }),
    ).rejects.toBeInstanceOf(AccountError);
    await expect(
      buildProvisionSql({ slot: 1, username: 'golu', displayName: 'G', password: 'short' }),
    ).rejects.toBeInstanceOf(AccountError);
    await expect(
      buildProvisionSql({
        slot: 1,
        username: 'bad name!',
        displayName: 'G',
        password: 'long-enough-pass',
      }),
    ).rejects.toBeInstanceOf(AccountError);
  });
});
