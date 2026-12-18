import { mkdirSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import pg from 'pg';
import { USERS, login, pickAndLock, roundText } from './helpers.js';

// Visual capture of every scene into test-results/visual/. Runs after duel.spec.ts in the same
// webServer/database. Reduced motion is explicitly OFF so the real animations are captured.
test.describe.configure({ mode: 'serial' });

const OUT = 'test-results/visual';
const DB_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://golu:golu_local_dev_only@127.0.0.1:5432/golu_duel_test';

let ctxA: BrowserContext;
let ctxB: BrowserContext;
let a: Page;
let b: Page;

async function noOverflow(page: Page, label: string): Promise<void> {
  const o = await page.evaluate(() => ({
    sw: document.scrollingElement?.scrollWidth ?? 0,
    iw: window.innerWidth,
  }));
  expect(o.sw, `${label}: horizontal overflow ${o.sw} > ${o.iw}`).toBeLessThanOrEqual(o.iw);
}

async function shot(page: Page, name: string): Promise<void> {
  await noOverflow(page, name);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

/** Test-only: edits matches.state_json in the *_test database (e2e/serve.mjs guards the name). */
async function patchActiveState(
  patch: (players: Record<string, unknown>[]) => void,
): Promise<void> {
  expect(new URL(DB_URL).pathname).toMatch(/_test$/);
  const pool = new pg.Pool({ connectionString: DB_URL, max: 1 });
  try {
    const res = await pool.query<{
      id: string;
      state_json: { players: Record<string, unknown>[] };
    }>("select id, state_json from matches where status = 'active'");
    expect(res.rows).toHaveLength(1);
    const row = res.rows[0];
    if (!row) throw new Error('no active match');
    patch(row.state_json.players);
    await pool.query('update matches set state_json = $1 where id = $2', [
      JSON.stringify(row.state_json),
      row.id,
    ]);
  } finally {
    await pool.end();
  }
}

async function reloadBoth(): Promise<void> {
  await Promise.all([a.reload(), b.reload()]);
  await expect(a.getByTestId('battle-screen')).toBeVisible();
  await expect(b.getByTestId('battle-screen')).toBeVisible();
  await expect(a.getByTestId('lock-in')).toBeVisible();
  await expect(b.getByTestId('lock-in')).toBeVisible();
}

async function frames(page: Page, prefix: string, count: number, everyMs: number): Promise<void> {
  const t0 = Date.now();
  for (let i = 0; i < count; i++) {
    const wait = t0 + i * everyMs - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    await shot(page, `${prefix}-${String(i).padStart(2, '0')}`);
  }
}

async function lockAction(page: Page, id: string): Promise<void> {
  const btn = page.getByTestId(`action-${id}`);
  await btn.scrollIntoViewIfNeeded();
  await btn.click();
  const lock = page.getByTestId('lock-in');
  await lock.click();
}

test.beforeAll(async ({ browser }) => {
  mkdirSync(OUT, { recursive: true });
  ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
  ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  a = await ctxA.newPage();
  b = await ctxB.newPage();
  for (const p of [a, b]) await p.emulateMedia({ reducedMotion: 'no-preference' });
});

test.afterAll(async () => {
  await ctxA.close();
  await ctxB.close();
});

test('visual: login, lobby, select, VS splash', async () => {
  test.setTimeout(120_000);
  await a.goto('/');
  await expect(a.getByTestId('login-screen')).toBeVisible();
  await a.waitForTimeout(900);
  await shot(a, '01-login');
  await login(a, 0);
  await login(b, 1);
  await expect(a.getByTestId('online-badge-2')).toHaveAttribute('data-online', 'true');
  await expect(a.getByTestId('online-badge-1')).toHaveAttribute('data-online', 'true');
  await a.waitForTimeout(700);
  await shot(a, '02-lobby');

  await a.getByTestId('lobby-create').click();
  await expect(b.getByTestId('lobby-join')).toBeVisible();
  await b.getByTestId('lobby-join').click();
  await expect(b.getByTestId('select-screen')).toBeVisible();
  await a.getByTestId('character-card-pyromancer').click();
  await b.getByTestId('character-card-frost_witch').click();
  await expect(a.getByTestId('character-card-pyromancer')).toHaveAttribute('aria-pressed', 'true');
  await a.waitForTimeout(800);
  await shot(a, '03-select');
  await a.getByTestId('ready-toggle').click();
  await expect(b.getByTestId('player-status-1')).toHaveAttribute('data-ready', 'true');
  await a.waitForTimeout(400);
  await shot(a, '03-select-ready');

  await b.getByTestId('ready-toggle').click();
  await expect(a.getByTestId('vs-splash')).toBeVisible();
  await a.waitForTimeout(900);
  await shot(a, '04-vs-splash-a');
  await a.waitForTimeout(600);
  await shot(a, '04-vs-splash-b');
  await expect(a.getByTestId('vs-splash')).toHaveCount(0, { timeout: 8000 });
});

test('visual: battle idle in three viewports, card raised, locked states', async () => {
  test.setTimeout(120_000);
  await expect(a.getByTestId('lock-in')).toBeVisible();
  await a.waitForTimeout(800);
  const sizes = [
    { n: '05-battle-portrait-390x844', w: 390, h: 844 },
    { n: '06-battle-landscape-844x390', w: 844, h: 390 },
    { n: '07-battle-desktop-1280x800', w: 1280, h: 800 },
  ];
  for (const s of sizes) {
    await a.setViewportSize({ width: s.w, height: s.h });
    await a.waitForTimeout(700);
    await shot(a, s.n);
  }
  await a.setViewportSize({ width: 390, height: 844 });
  await a.waitForTimeout(400);
  await a.getByTestId('action-fireball').click();
  await a.waitForTimeout(600);
  await shot(a, '08-card-selected-portrait');
  await a.setViewportSize({ width: 1280, height: 800 });
  await a.waitForTimeout(500);
  await shot(a, '08-card-selected-desktop');

  await a.getByTestId('lock-in').click();
  await expect(a.getByTestId('own-locked')).toBeVisible();
  await expect(b.getByTestId('opponent-locked')).toBeVisible();
  await a.waitForTimeout(900);
  await shot(a, '09-locked-own-desktop');
  await b.waitForTimeout(100);
  await shot(b, '09-locked-opponent-portrait');

  // Round resolution frames on desktop (A) right after B locks.
  const before = await roundText(a);
  expect(await pickAndLock(b)).toBe(true);
  await frames(a, '10-resolve-desktop', 10, 350);
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(before);
  await a.waitForTimeout(1500);
  await shot(a, '10-resolve-desktop-after');
});

test('visual: Banka Yadav Attack cinematic, then result screens', async () => {
  test.setTimeout(180_000);
  await patchActiveState((players) => {
    const p0 = players[0];
    if (!p0) throw new Error('no player 0');
    p0.ultimateCharge = 100;
    p0.mana = 10;
  });
  await a.setViewportSize({ width: 390, height: 844 });
  await reloadBoth();
  await a.waitForTimeout(600);
  await expect(a.getByTestId('action-banka_yadav')).toHaveAttribute('data-available', 'true');
  await shot(a, '11-banka-ready-portrait');
  await lockAction(a, 'banka_yadav');
  await expect(a.getByTestId('own-locked')).toBeVisible();
  const before = await roundText(a);
  expect(await pickAndLock(b)).toBe(true);
  await frames(a, '12-banka-portrait', 16, 500);
  await expect
    .poll(
      async () =>
        (await roundText(a)) !== before || (await a.getByTestId('result-screen').count()) > 0,
      {
        timeout: 30_000,
      },
    )
    .toBe(true);

  if ((await a.getByTestId('result-screen').count()) === 0) {
    // Banka did not finish the duel: leave the opponent on 1 HP and land a normal hit.
    await patchActiveState((players) => {
      const p1 = players[1];
      if (!p1) throw new Error('no player 1');
      p1.health = 1;
    });
    await reloadBoth();
    expect(await pickAndLock(a)).toBe(true);
    expect(await pickAndLock(b)).toBe(true);
    await frames(a, '13-ko-portrait', 8, 400);
  }
  await expect(a.getByTestId('result-screen')).toBeVisible({ timeout: 30_000 });
  await expect(b.getByTestId('result-screen')).toBeVisible({ timeout: 30_000 });
  await a.waitForTimeout(2500);
  await b.waitForTimeout(100);
  for (const [who, p] of [
    ['a', a],
    ['b', b],
  ] as const) {
    const outcome = (await p.getByTestId('result-outcome').getAttribute('data-outcome')) ?? 'x';
    await shot(p, `14-result-${outcome}-${who}`);
  }
});

test('visual: history, leaderboard, settings', async () => {
  test.setTimeout(60_000);
  await a.getByTestId('back-to-lobby').click();
  await expect(a.getByTestId('lobby-screen')).toBeVisible();
  await a.getByTestId('nav-history').click();
  await expect(a.getByTestId('history-item').first()).toBeVisible();
  await a.waitForTimeout(700);
  await shot(a, '15-history');
  await a.getByTestId('history-item').first().click();
  await expect(a.getByTestId('history-detail')).toBeVisible();
  await a.waitForTimeout(600);
  await shot(a, '15-history-detail');
  await a.getByTestId('history-back').click();
  await a.getByTestId('tab-leaderboard').click();
  await expect(a.getByTestId('leaderboard')).toBeVisible();
  await a.waitForTimeout(800);
  await shot(a, '16-leaderboard');
  await a.getByTestId('nav-back').click();
  await a.getByTestId('nav-settings').click();
  await expect(a.getByTestId('settings-screen')).toBeVisible();
  await a.waitForTimeout(700);
  await shot(a, '17-settings');
  expect(USERS[0].username).not.toBe('');
});

/** Test-only: sets the arena of the open setup match in the *_test database. */
async function setSetupArena(arenaId: string): Promise<void> {
  expect(new URL(DB_URL).pathname).toMatch(/_test$/);
  const pool = new pg.Pool({ connectionString: DB_URL, max: 1 });
  try {
    const res = await pool.query("update matches set arena_id = $1 where status = 'setup'", [
      arenaId,
    ]);
    expect(res.rowCount).toBe(1);
  } finally {
    await pool.end();
  }
}

async function startMatch(arenaId: string): Promise<void> {
  await a.getByTestId('lobby-create').click();
  await expect(b.getByTestId('lobby-join')).toBeVisible();
  await b.getByTestId('lobby-join').click();
  await expect(b.getByTestId('select-screen')).toBeVisible();
  await setSetupArena(arenaId);
  await Promise.all([a.reload(), b.reload()]);
  await expect(a.getByTestId('select-screen')).toBeVisible();
  await expect(b.getByTestId('select-screen')).toBeVisible();
  await a.getByTestId('character-card-pyromancer').click();
  await b.getByTestId('character-card-frost_witch').click();
  await expect(a.getByTestId('character-card-pyromancer')).toHaveAttribute('aria-pressed', 'true');
  await a.waitForTimeout(700);
}

async function forfeitAndLeave(): Promise<void> {
  await a.getByLabel('More options').click();
  await a.getByTestId('forfeit').click();
  await a.getByTestId('forfeit-confirm').click();
  await expect(a.getByTestId('result-screen')).toBeVisible();
  await expect(b.getByTestId('result-screen')).toBeVisible();
  await a.getByTestId('back-to-lobby').click();
  await b.getByTestId('back-to-lobby').click();
  await expect(a.getByTestId('lobby-screen')).toBeVisible();
  await expect(b.getByTestId('lobby-screen')).toBeVisible();
}

test('visual v2: settings sliders and cat skin, then two arena intros', async () => {
  test.setTimeout(180_000);
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByTestId('cat-skin-shadow').click();
  await expect(a.getByTestId('settings-cat-skin')).toHaveAttribute('data-value', 'shadow');
  await expect(a.getByTestId('settings-save-msg')).toHaveText('Saved');
  await a.waitForTimeout(500);
  await noOverflow(a, '18-settings-v2');
  await a.screenshot({ path: `${OUT}/18-settings-v2-full.png`, fullPage: true });
  await a.setViewportSize({ width: 844, height: 390 });
  await a.waitForTimeout(500);
  await noOverflow(a, '18-settings-v2-landscape');
  await a.screenshot({ path: `${OUT}/18-settings-v2-landscape-full.png`, fullPage: true });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByTestId('nav-back').click();
  await expect(a.getByTestId('lobby-screen')).toBeVisible();
  await b.getByTestId('back-to-lobby').click();
  await expect(b.getByTestId('lobby-screen')).toBeVisible();

  for (const [i, arena] of ['volcanic_crater', 'storm_temple'].entries()) {
    await startMatch(arena);
    await shot(a, `19-select-v2-${arena}`);
    await a.setViewportSize({ width: 844, height: 390 });
    await a.waitForTimeout(500);
    await noOverflow(a, `19-select-v2-${arena}-landscape`);
    await a.screenshot({ path: `${OUT}/19-select-v2-${arena}-landscape-full.png`, fullPage: true });
    await a.setViewportSize({ width: 390, height: 844 });
    await a.getByTestId('ready-toggle').click();
    await b.getByTestId('ready-toggle').click();
    await expect(a.getByTestId('battle-screen')).toBeVisible();
    await frames(a, `20-intro-${arena}`, 7, 600);
    await expect(a.getByTestId('lock-in')).toBeVisible();
    if (i === 0) await forfeitAndLeave();
  }
});

test('visual v2: picker, cat companion, round-3 event banner, ultimate cinematic', async () => {
  test.setTimeout(240_000);
  // Continues in the storm_temple match from the previous test.
  await a.waitForTimeout(800);
  await shot(a, '21-battle-cat-shadow-portrait');
  await a.getByTestId('action-fireball').click();
  await a.getByTestId('prediction-attack').click();
  await a.waitForTimeout(500);
  await shot(a, '22-prediction-picker-portrait');
  await a.setViewportSize({ width: 844, height: 390 });
  await a.waitForTimeout(600);
  await shot(a, '22-prediction-picker-landscape');
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByTestId('lock-in').click();
  await expect(a.getByTestId('own-prediction')).toBeVisible();
  await a.waitForTimeout(400);
  await shot(a, '22-prediction-locked-portrait');
  const r1 = await roundText(a);
  expect(await pickAndLock(b)).toBe(true);
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(r1);
  await a.waitForTimeout(800);
  await shot(a, '23-after-guess-resolved');

  const r2 = await roundText(a);
  expect(await pickAndLock(a)).toBe(true);
  expect(await pickAndLock(b)).toBe(true);
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(r2);
  await expect(a.getByTestId('event-banner')).toBeVisible({ timeout: 15_000 });
  await frames(a, '24-event-round3', 4, 500);
  await a.setViewportSize({ width: 844, height: 390 });
  await a.waitForTimeout(600);
  await shot(a, '24-event-round3-landscape');
  await a.setViewportSize({ width: 390, height: 844 });

  await patchActiveState((players) => {
    const p0 = players[0];
    if (!p0) throw new Error('no player 0');
    p0.ultimateCharge = 100;
    p0.mana = 10;
  });
  await reloadBoth();
  await a.waitForTimeout(500);
  await expect(a.getByTestId('action-inferno')).toHaveAttribute('data-available', 'true');
  await shot(a, '25-ultimate-ready');
  const r3 = await roundText(a);
  await lockAction(a, 'inferno');
  await expect(a.getByTestId('own-locked')).toBeVisible();
  expect(await pickAndLock(b)).toBe(true);
  await frames(a, '26-ultimate-inferno', 10, 450);
  await expect
    .poll(
      async () => (await roundText(a)) !== r3 || (await a.getByTestId('result-screen').count()) > 0,
      { timeout: 30_000 },
    )
    .toBe(true);
  await a.waitForTimeout(1000);
  await shot(a, '27-after-ultimate');
  if ((await a.getByTestId('result-screen').count()) === 0) await forfeitAndLeave();
  else {
    await a.getByTestId('back-to-lobby').click();
    await b.getByTestId('back-to-lobby').click();
  }
});
