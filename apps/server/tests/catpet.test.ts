/** Cosmetic "Pet Savita Billi" relay: authenticated, validated, rate limited, no state effect. */
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { matches } from '../src/db/schema.js';
import { setupTestDb, type TestDb } from './helpers/db.js';
import { setupDuo, startMatch, type Duo } from './helpers/realtime.js';

let t: TestDb;
let duo: Duo | null = null;
beforeAll(async () => {
  t = await setupTestDb();
});
afterAll(async () => {
  await t.close();
});
afterEach(async () => {
  await duo?.cleanup();
  duo = null;
});

describe('cat:pet', () => {
  it('relays to both players, rate limits, validates and never changes the match', async () => {
    duo = await setupDuo(t);
    const { alice, bob } = duo;
    const matchId = await startMatch(duo);
    const [before] = await t.db.select().from(matches).where(eq(matches.id, matchId));

    expect(await alice.emit('cat:pet', { matchId })).toMatchObject({ ok: true });
    expect(await bob.waitFor('cat:petted')).toEqual({ matchId, fromSlot: 1 });
    expect(await alice.waitFor('cat:petted')).toEqual({ matchId, fromSlot: 1 });

    // A second pet right away is rate limited.
    expect(await alice.emit('cat:pet', { matchId })).toMatchObject({
      ok: false,
      error: { code: 'rate_limited' },
    });
    // Bad payloads and unknown matches are rejected.
    expect(await bob.emit('cat:pet', { matchId: 'nope' })).toMatchObject({
      ok: false,
      error: { code: 'invalid_payload' },
    });
    expect(await bob.emit('cat:pet', { matchId, extra: 1 })).toMatchObject({
      ok: false,
      error: { code: 'invalid_payload' },
    });
    expect(await bob.emit('cat:pet', { matchId: randomUUID() })).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    });

    const [after] = await t.db.select().from(matches).where(eq(matches.id, matchId));
    expect(after?.stateVersion).toBe(before?.stateVersion);
    expect(after?.stateJson).toEqual(before?.stateJson);
  });
});
