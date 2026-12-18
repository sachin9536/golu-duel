import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { USERS, checkLayout, login, pickAndLock, playToResult, roundText } from './helpers.js';

// One serial story with two isolated browser contexts (two devices).
test.describe.configure({ mode: 'serial' });

let ctxA: BrowserContext;
let ctxB: BrowserContext;
let a: Page;
let b: Page;
const consoleErrors: string[] = [];

test.beforeAll(async ({ browser }) => {
  ctxA = await browser.newContext();
  ctxB = await browser.newContext();
  a = await ctxA.newPage();
  b = await ctxB.newPage();
  for (const [name, p] of [
    ['A', a],
    ['B', b],
  ] as const) {
    p.on('pageerror', (e) => consoleErrors.push(`${name} pageerror: ${e.message}`));
  }
});

test.afterAll(async () => {
  await ctxA.close();
  await ctxB.close();
});

test('login: wrong password fails, correct passwords succeed on two devices', async () => {
  await a.goto('/');
  await expect(a.getByTestId('login-screen')).toBeVisible();
  await checkLayout(a, 'login', { tag: '01-login', buttons: ['login-submit'] });
  await a.getByTestId('login-username').fill(USERS[0].username);
  await a.getByTestId('login-password').fill('definitely-the-wrong-password');
  await a.getByTestId('login-submit').click();
  await expect(a.getByTestId('login-error')).toBeVisible();
  await expect(a.getByTestId('lobby-screen')).toHaveCount(0);

  await login(a, 0);
  await login(b, 1);
});

test('lobby shows both players online on both devices', async () => {
  for (const p of [a, b]) {
    await expect(p.getByTestId('online-badge-1')).toHaveAttribute('data-online', 'true');
    await expect(p.getByTestId('online-badge-2')).toHaveAttribute('data-online', 'true');
  }
  await checkLayout(a, 'lobby', {
    tag: '02-lobby',
    buttons: ['lobby-create', 'nav-history', 'nav-settings'],
  });
});

test('create / join, character selection and ready', async () => {
  await a.getByTestId('lobby-create').click();
  await expect(a.getByTestId('select-screen')).toBeVisible();
  await expect(b.getByTestId('lobby-join')).toBeVisible();
  await b.getByTestId('lobby-join').click();
  await expect(b.getByTestId('select-screen')).toBeVisible();

  await a.getByTestId('character-card-pyromancer').click();
  await b.getByTestId('character-card-frost_witch').click();
  await expect(a.getByTestId('character-card-pyromancer')).toHaveAttribute('aria-pressed', 'true');
  await checkLayout(a, 'character select', {
    tag: '03-select',
    buttons: ['ready-toggle'],
  });

  await a.getByTestId('ready-toggle').click();
  await expect(b.getByTestId('player-status-1')).toHaveAttribute('data-ready', 'true');
  await b.getByTestId('ready-toggle').click();
  await expect(a.getByTestId('battle-screen')).toBeVisible();
  await expect(b.getByTestId('battle-screen')).toBeVisible();
});

test('battle: layout, hidden information, refresh restores state', async () => {
  await expect(a.getByTestId('lock-in')).toBeVisible();
  await expect(b.getByTestId('lock-in')).toBeVisible();
  await checkLayout(a, 'battle', {
    tag: '04-battle',
    buttons: ['lock-in', 'action-fireball'],
  });

  // A locks first: B must learn only that A locked, never which action.
  expect(await pickAndLock(a)).toBe(true);
  await expect(a.getByTestId('own-locked')).toBeVisible();
  await expect(b.getByTestId('opponent-locked')).toBeVisible();
  await expect(b.getByTestId('lock-state-1')).toHaveAttribute('data-locked', 'true');
  await expect(b.getByTestId('own-locked')).toHaveCount(0);
  await expect(b.getByTestId('log-entry')).toHaveCount(0);
  await expect(b.getByTestId('dialogue-bubble')).toHaveCount(0);
  const sniffed = await b.evaluate(() => document.body.innerText);
  expect(sniffed).not.toMatch(/Asha (cast|used)/i);

  // Refresh the locker mid-round: server state must restore the locked selection.
  await a.reload();
  await expect(a.getByTestId('battle-screen')).toBeVisible();
  await expect(a.getByTestId('own-locked')).toBeVisible();
  const roundBefore = await roundText(a);

  // B locks: round resolves for both.
  expect(await pickAndLock(b)).toBe(true);
  await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(roundBefore);
  await expect(a.getByTestId('log-entry').first()).toBeVisible();
  await expect(b.getByTestId('log-entry').first()).toBeVisible();

  // Refresh the other device between rounds too.
  await b.reload();
  await expect(b.getByTestId('battle-screen')).toBeVisible();
  await expect(b.getByTestId('lock-in')).toBeVisible();
  expect(await roundText(b)).toBe(await roundText(a));
});

test('a full natural match is played through the UI to the result screen', async () => {
  const rounds = await playToResult(a, b);
  expect(rounds).toBeGreaterThan(0);
  for (const p of [a, b]) {
    await expect(p.getByTestId('result-outcome')).toBeVisible();
    await expect(p.getByTestId('result-player-1')).toBeVisible();
    await expect(p.getByTestId('result-player-2')).toBeVisible();
  }
  await checkLayout(a, 'result', { tag: '05-result', buttons: ['rematch-button'] });
  const oa = await a.getByTestId('result-outcome').getAttribute('data-outcome');
  const ob = await b.getByTestId('result-outcome').getAttribute('data-outcome');
  expect([oa, ob].sort()).toEqual(oa === 'draw' ? ['draw', 'draw'] : ['loss', 'win']);
});

test('rematch requested by both leads both to character select', async () => {
  await a.getByTestId('rematch-button').click();
  await expect(a.getByTestId('rematch-waiting')).toBeVisible();
  await b.getByTestId('rematch-button').click();
  await expect(a.getByTestId('select-screen')).toBeVisible();
  await expect(b.getByTestId('select-screen')).toBeVisible();
  await a.getByTestId('leave-match').click();
  await expect(a.getByTestId('lobby-screen')).toBeVisible();
  // Leaving a setup match cancels it for both players.
  await expect(b.getByTestId('lobby-screen')).toBeVisible();
});

test('history lists the match and the leaderboard counts it', async () => {
  await a.getByTestId('nav-history').click();
  await expect(a.getByTestId('history-item').first()).toBeVisible();
  await expect(a.getByTestId('history-item')).toHaveCount(1);
  await a.getByTestId('history-item').first().click();
  await expect(a.getByTestId('history-detail')).toBeVisible();
  await a.getByTestId('history-back').click();
  await a.getByTestId('tab-leaderboard').click();
  await expect(a.getByTestId('leaderboard')).toBeVisible();
  await expect(a.getByTestId('leaderboard')).toContainText('1 completed match');
  const results = await Promise.all(
    [1, 2].map(async (slot) => {
      const w = Number(await a.getByTestId(`lb-wins-${slot}`).textContent());
      const l = Number(await a.getByTestId(`lb-losses-${slot}`).textContent());
      const card = (await a.getByTestId(`leaderboard-card-${slot}`).textContent()) ?? '';
      const d = Number(/Draws(\d+)/.exec(card)?.[1] ?? '0');
      return w + l + d;
    }),
  );
  expect(results).toEqual([1, 1]);
  await a.getByTestId('nav-back').click();
  await expect(a.getByTestId('lobby-screen')).toBeVisible();
});

test('custom taunt with HTML-like text is shown literally and never executed', async () => {
  const payload = '<img src=x onerror=alert(1)> <b>hi</b>';
  let dialogs = 0;
  a.on('dialog', (d) => {
    dialogs++;
    void d.dismiss();
  });
  await a.getByTestId('nav-settings').click();
  await expect(a.getByTestId('taunt-manager')).toBeVisible();
  await a.getByTestId('taunt-new-input').fill(payload);
  await a.getByTestId('taunt-add').click();
  const item = a.locator('[data-testid^="taunt-item-"]', { hasText: payload });
  await expect(item).toBeVisible();
  await expect(item).toContainText(payload);
  expect(await item.locator('img, b').count()).toBe(0);
  expect(dialogs).toBe(0);
  await a.reload();
  await a.getByTestId('nav-settings').click();
  await expect(a.locator('[data-testid^="taunt-item-"]', { hasText: payload })).toHaveCount(1);
});

test('logout returns to login and protects the session', async () => {
  await a.getByTestId('settings-logout').click();
  await expect(a.getByTestId('login-screen')).toBeVisible();
  await a.reload();
  await expect(a.getByTestId('login-screen')).toBeVisible();
  const res = await a.request.get('/api/auth/me');
  expect(res.status()).toBe(401);
  await b.getByTestId('logout').click();
  await expect(b.getByTestId('login-screen')).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
