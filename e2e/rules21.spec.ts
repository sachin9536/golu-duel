import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { expireActiveDeadline, login, pickAndLock, readyUp, roundText } from './helpers.js';

// Rules 2.1.0 through the real UI, on one 30-second-timer match:
// (a) the guess window (Free Read) opens after every Lock In and sends the action with the prediction;
// (b) the opponent never sees the guess, nor (during setup) the other player's spellbook;
// (c) a round nobody locks in is auto-hesitated by the server timer (deadline moved into the past
//     in the *_test database, so the test does not wait 30 real seconds).
test.describe.configure({ mode: 'serial' });

let ctxA: BrowserContext;
let ctxB: BrowserContext;
let a: Page;
let b: Page;
const framesToB: string[] = [];

test.beforeAll(async ({ browser }) => {
  ctxA = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true });
  ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  a = await ctxA.newPage();
  b = await ctxB.newPage();
  b.on('websocket', (ws) => {
    ws.on('framereceived', (f) => {
      framesToB.push(typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8'));
    });
  });
});

test.afterAll(async () => {
  await ctxA.close();
  await ctxB.close();
});

test('timer match setup: options reach the joiner, the spellbook stays private', async () => {
  await login(a, 0);
  await login(b, 1);
  await a.getByTestId('opt-timer-30').click();
  await expect(a.getByTestId('opt-timer-30')).toHaveAttribute('aria-checked', 'true');
  await a.getByTestId('lobby-create').click();
  await expect(b.getByTestId('lobby-match-options')).toContainText(/30/);
  await b.getByTestId('lobby-join').click();
  await expect(b.getByTestId('select-screen')).toBeVisible();
  await expect(a.getByTestId('select-screen')).toBeVisible();
  await a.getByTestId('character-card-pyromancer').click();
  await b.getByTestId('character-card-frost_witch').click();

  // A builds a spellbook that differs from the recommended seven: one off, one on.
  await a.getByTestId('step-spellbook').click();
  await a.getByTestId('spellbook-recommended').click();
  const spells = a.locator('[data-testid^="spell-"]:not([data-testid^="spell-locked"])');
  const ids = await spells.evaluateAll((els) =>
    els.map((el) => ({
      id: (el.getAttribute('data-testid') ?? '').replace('spell-', ''),
      on: el.getAttribute('aria-pressed') === 'true',
    })),
  );
  const off = ids.find((s) => s.on && s.id !== 'fireball');
  const on = ids.find((s) => !s.on);
  if (!off || !on) throw new Error('spellbook has no toggleable cards');
  await a.getByTestId(`spell-${off.id}`).click();
  await a.getByTestId(`spell-${on.id}`).click();
  await expect(a.getByTestId('spellbook-counter')).toContainText('7/7');
  await a.getByTestId('ready-toggle').click();
  await expect(b.getByTestId('player-status-1')).toHaveAttribute('data-ready', 'true');

  // B has seen A ready, but nothing of A's spellbook.
  expect(await b.getByTestId('opponent-spellbook').count()).toBe(0);
  const beforeBattle = framesToB.join('\n');
  expect(beforeBattle, 'A-only spell id leaked to B during setup').not.toContain(`"${on.id}"`);

  await readyUp(b);
  await expect(a.getByTestId('lock-in')).toBeVisible({ timeout: 20_000 });
  await expect(b.getByTestId('lock-in')).toBeVisible({ timeout: 20_000 });
  await expect(a.getByTestId('turn-timer')).toBeVisible();
});

test('(a)(b) guess window sends the prediction; the opponent never sees it', async () => {
  await expect(a.getByTestId('battle-screen')).toHaveAttribute('data-timer', 'true');
  await a.getByTestId('action-fireball').click();
  await a.getByTestId('lock-in').click();
  await expect(a.getByTestId('prediction-picker')).toBeVisible();
  // Nothing was sent yet: B still sees no lock.
  await expect(b.getByTestId('opponent-locked')).toHaveCount(0);
  for (const id of ['attack', 'defence', 'utility', 'ultimate', 'none']) {
    const box = await a.getByTestId(`prediction-${id}`).boundingBox();
    expect(box?.width ?? 0, `${id} width`).toBeGreaterThanOrEqual(44);
    expect(box?.height ?? 0, `${id} height`).toBeGreaterThanOrEqual(44);
  }
  const mark = framesToB.length;
  await a.getByTestId('prediction-defence').click(); // B will attack, so this guess is wrong
  await expect(a.getByTestId('own-prediction')).toBeVisible();
  await expect(b.getByTestId('opponent-locked')).toBeVisible();

  // B sees only "locked": no guess in the DOM and none in the frames received since.
  expect(await b.getByTestId('own-prediction').count()).toBe(0);
  expect(await b.evaluate(() => document.body.innerHTML)).not.toMatch(/data-prediction/i);
  const sinceLock = framesToB.slice(mark).join('\n');
  expect(sinceLock).not.toMatch(/"prediction"\s*:\s*"(attack|defence|utility|ultimate)"/);
  expect(sinceLock).not.toContain('lightning_bolt');

  const r1 = await roundText(a);
  expect(await pickAndLock(b)).toBe(true);
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(r1);
  await expect(a.getByTestId('log-entry').filter({ hasText: /guess/i }).first()).toBeAttached();
});

test('(a) Free Read: no lockout after a wrong guess, the guess window opens again at once', async () => {
  await expect(a.getByTestId('lock-in')).toBeVisible();
  await a.getByTestId('action-fireball').click();
  await a.getByTestId('lock-in').click();
  await expect(a.getByTestId('prediction-picker')).toBeVisible();
  await expect(a.getByTestId('prediction-picker')).not.toContainText(
    /cooldown|lockout|not enough/i,
  );
  await a.getByTestId('prediction-none').click();
  await expect(a.getByTestId('own-locked')).toBeVisible();
  const r2 = await roundText(a);
  expect(await pickAndLock(b)).toBe(true);
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(r2);
});

test('(c) a timer round nobody locks in is auto-hesitated by the server', async () => {
  await expect(a.getByTestId('lock-in')).toBeVisible();
  await expect(b.getByTestId('lock-in')).toBeVisible();
  const r3 = await roundText(a);
  await expect(a.getByTestId('turn-timer')).toBeVisible();
  await expireActiveDeadline();
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(r3);
  for (const p of [a, b]) {
    await expect(
      p
        .getByTestId('log-entry')
        .filter({ hasText: /hesitat/i })
        .first(),
    ).toBeAttached({
      timeout: 15_000,
    });
  }
  // Leave no active match behind.
  await a.getByLabel('More options').click();
  await a.getByTestId('forfeit').click();
  await a.getByTestId('forfeit-confirm').click();
  await expect(a.getByTestId('result-screen')).toBeVisible();
  await expect(b.getByTestId('result-screen')).toBeVisible();
  await a.getByTestId('back-to-lobby').click();
  await b.getByTestId('back-to-lobby').click();
  await expect(a.getByTestId('lobby-screen')).toBeVisible();
});
