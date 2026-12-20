import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { login, lockIn, pickAndLock, readyUp, roundText } from './helpers.js';

// Rules 2.0.0 through the real UI: arena, prediction, hidden guesses, round event, settings.
// Runs between duel.spec.ts and visual.spec.ts; it leaves no active match behind (it forfeits).
test.describe.configure({ mode: 'serial' });

let ctxA: BrowserContext;
let ctxB: BrowserContext;
let a: Page;
let b: Page;
const pageErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  ctxA = await browser.newContext({ viewport: { width: 390, height: 844 } });
  ctxB = await browser.newContext({ viewport: { width: 390, height: 844 } });
  a = await ctxA.newPage();
  b = await ctxB.newPage();
  for (const [n, p] of [
    ['A', a],
    ['B', b],
  ] as const) {
    p.on('pageerror', (e) => pageErrors.push(`${n}: ${e.message}`));
  }
});

test.afterAll(async () => {
  await ctxA.close();
  await ctxB.close();
});

async function lockedTotalCost(page: Page): Promise<number> {
  const text = (await page.getByTestId('lock-in').textContent()) ?? '';
  const m = /(\d+) mana/.exec(text);
  if (!m?.[1]) throw new Error(`no mana cost in lock button: ${text}`);
  return Number(m[1]);
}

test('(a) the arena name shows in character select and in battle', async () => {
  await login(a, 0);
  await login(b, 1);
  await a.getByTestId('lobby-create').click();
  await b.getByTestId('lobby-join').click();
  await expect(a.getByTestId('select-screen')).toBeVisible();
  await expect(b.getByTestId('select-screen')).toBeVisible();
  await expect(a.getByTestId('arena-card')).toBeVisible();
  const nameA = ((await a.getByTestId('arena-name').textContent()) ?? '').trim();
  const nameB = ((await b.getByTestId('arena-name').textContent()) ?? '').trim();
  expect(nameA.length).toBeGreaterThan(2);
  expect(nameB).toBe(nameA);
  await expect(a.getByTestId('character-passive').first()).toBeVisible();
  await expect(a.getByTestId('character-ultimate').first()).toBeVisible();

  await a.getByTestId('character-card-pyromancer').click();
  await b.getByTestId('character-card-frost_witch').click();
  await readyUp(a);
  await readyUp(b);
  await expect(a.getByTestId('battle-screen')).toBeVisible();
  await expect(b.getByTestId('battle-screen')).toBeVisible();
  await expect(a.getByTestId('lock-in')).toBeVisible();

  // Arena rules live in the info sheet now (tap the info button, close with the X).
  await a.getByTestId('info-button').click();
  await expect(a.getByTestId('info-sheet')).toContainText(nameA);
  await a.getByTestId('info-close').click();
  await expect(a.getByTestId('info-sheet')).toHaveCount(0);
});

test('(b)(c)(d) lock with a free prediction (no surcharge), hidden from the opponent, outcome in the log', async () => {
  await expect(a.getByTestId('lock-in')).toBeVisible();
  const manaBefore = Number(await a.getByTestId('mana-1').textContent());

  await a.getByTestId('action-fireball').click();
  const base = await lockedTotalCost(a);
  // The guess window opens after Lock In; Back returns to choosing without sending anything.
  await a.getByTestId('lock-in').click();
  await expect(a.getByTestId('prediction-picker')).toBeVisible();
  await expect(a.getByTestId('prediction-status')).toContainText('guessing is free');
  await expect(a.getByTestId('prediction-reason')).toContainText('+1 mana');
  await a.getByTestId('guess-back').click();
  await expect(a.getByTestId('prediction-picker')).toHaveCount(0);
  await expect(a.getByTestId('own-locked')).toHaveCount(0);
  await lockIn(a, 'defence');
  await expect(a.getByTestId('own-locked')).toBeVisible();
  await expect(a.getByTestId('own-prediction')).toBeVisible();

  // (c) B sees that A locked, and nothing about the guess.
  await expect(b.getByTestId('opponent-locked')).toBeVisible();
  await expect(b.getByTestId('own-prediction')).toHaveCount(0);
  // The Free Read rule lives in the info sheet (there is no lockout state any more).
  await b.getByTestId('info-button').click();
  await expect(b.getByTestId('info-free-read')).toBeVisible();
  await b.getByTestId('info-close').click();
  const bText = await b.evaluate(() => document.body.innerText);
  expect(bText).not.toMatch(/Your guess/i);
  expect(bText).not.toMatch(/guessed/i);
  const bTestids = await b.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid]')).map((n) =>
      n.getAttribute('data-testid'),
    ),
  );
  expect(bTestids).not.toContain('own-prediction');
  const bHtml = await b.evaluate(() => document.body.innerHTML);
  expect(bHtml).not.toMatch(/data-prediction/i);

  const roundBefore = await roundText(a);
  expect(await pickAndLock(b)).toBe(true); // B casts an attack: A guessed Defence, so it is wrong.
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(roundBefore);

  // (d) the outcome is in both logs.
  for (const p of [a, b]) {
    await expect(p.getByTestId('log-entry').filter({ hasText: /guess/i }).first()).toBeAttached();
  }
  await expect(a.getByTestId('log-entry').filter({ hasText: /guess/i }).first()).toContainText(
    /Defence/,
  );

  // Free Read: a wrong guess costs nothing extra: only the card is paid, +2 regeneration in.
  await expect
    .poll(async () => Number(await a.getByTestId('mana-1').textContent()), { timeout: 15_000 })
    .toBe(Math.min(10, manaBefore - base + 2));
});

test('(f) the round 3 event banner appears after two quick rounds', async () => {
  // Round 2 was reached above; play it, then round 3 starts with an event.
  await expect(a.getByTestId('lock-in')).toBeVisible();
  await expect(a.getByTestId('event-banner')).toHaveCount(0);
  await expect(a.getByTestId('event-chip')).toHaveAttribute('data-active', 'false');
  const before = await roundText(a);
  await a.screenshot({ path: 'test-results/v2-round2-a.png' });
  await b.screenshot({ path: 'test-results/v2-round2-b.png' });
  for (const p of [a, b]) expect(await pickAndLock(p)).toBe(true);
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(before);
  expect(await roundText(a)).toMatch(/3/);
  for (const p of [a, b]) {
    // The banner shows briefly in the one banner queue; the info button keeps the event flagged.
    await expect(p.getByTestId('event-banner')).toHaveText(/\S{3,}/, { timeout: 15_000 });
    await expect(p.getByTestId('event-chip')).toHaveAttribute('data-active', 'true');
  }
});

test('(e) settings: cat skin and master volume persist across reload', async () => {
  await a.getByTestId('more-options').or(a.getByLabel('More options')).click();
  await a.getByTestId('forfeit').click();
  await a.getByTestId('forfeit-confirm').click();
  await expect(a.getByTestId('result-screen')).toBeVisible();
  await a.getByTestId('back-to-lobby').click();
  await a.getByTestId('nav-settings').click();
  await expect(a.getByTestId('settings-screen')).toBeVisible();
  await a.getByTestId('cat-skin-frost').click();
  await expect(a.getByTestId('settings-cat-skin')).toHaveAttribute('data-value', 'frost');
  const volumeSaved = a.waitForResponse(
    (r) =>
      r.url().includes('/api/profile') &&
      r.request().method() === 'PATCH' &&
      (r.request().postData() ?? '').includes('masterVolume'),
  );
  await a.getByTestId('settings-master-volume').fill('40');
  await volumeSaved;
  await expect(a.getByTestId('settings-save-msg')).toHaveText('Saved');

  await a.reload();
  await a.getByTestId('nav-settings').click();
  await expect(a.getByTestId('settings-cat-skin')).toHaveAttribute('data-value', 'frost');
  await expect(a.getByTestId('cat-skin-frost')).toHaveAttribute('aria-checked', 'true');
  await expect(a.getByTestId('settings-master-volume')).toHaveValue('40');

  // Leave the profile as the other specs expect it.
  await a.getByTestId('cat-skin-classic').click();
  await a.getByTestId('settings-master-volume').fill('100');
  await expect(a.getByTestId('settings-save-msg')).toHaveText('Saved');
  await a.getByTestId('settings-logout').click();
  await expect(a.getByTestId('login-screen')).toBeVisible();
  await expect(b.getByTestId('result-screen')).toBeVisible();
  await b.getByTestId('back-to-lobby').click();
  await b.getByTestId('logout').click();
  await expect(b.getByTestId('login-screen')).toBeVisible();
  expect(pageErrors).toEqual([]);
});
