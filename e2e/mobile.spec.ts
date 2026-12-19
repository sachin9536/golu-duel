import { mkdirSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import {
  layoutIssues,
  login,
  patchActiveMatch,
  pickAndLock,
  readyUp,
  roundText,
  setSetupArena,
} from './helpers.js';

// Device matrix: the real mobile viewport, device scale factor, touch and isMobile emulation for
// iPhone SE, iPhone 14 and Pixel 7 in both orientations, plus desktop. Player A is the device
// under test; player B is a fixed desktop context that only supplies the opponent's moves.
// Output: test-results/visual/<device>-<orientation>/<NN-name>.png. Every capture also runs the
// automated layout assertions in helpers.layoutIssues and the test fails with the full list.
test.describe.configure({ mode: 'serial' });

interface Device {
  name: string;
  orientation: 'portrait' | 'landscape';
  width: number;
  height: number;
  dpr: number;
  mobile: boolean;
}

const MATRIX: Device[] = [
  { name: 'iphone-se', orientation: 'portrait', width: 375, height: 667, dpr: 2, mobile: true },
  { name: 'iphone-se', orientation: 'landscape', width: 667, height: 375, dpr: 2, mobile: true },
  { name: 'iphone-14', orientation: 'portrait', width: 390, height: 844, dpr: 3, mobile: true },
  { name: 'iphone-14', orientation: 'landscape', width: 844, height: 390, dpr: 3, mobile: true },
  { name: 'pixel-7', orientation: 'portrait', width: 412, height: 915, dpr: 2.625, mobile: true },
  { name: 'pixel-7', orientation: 'landscape', width: 915, height: 412, dpr: 2.625, mobile: true },
  { name: 'desktop', orientation: 'landscape', width: 1280, height: 800, dpr: 1, mobile: false },
];

/** Layout problems of every device, asserted once at the end so one device cannot hide the rest. */
const allProblems: string[] = [];
let ctxB: BrowserContext;
let b: Page;

test.beforeAll(async ({ browser }) => {
  ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  b = await ctxB.newPage();
});

test.afterAll(async () => {
  await ctxB.close();
});

for (const dev of MATRIX) {
  const label = `${dev.name}-${dev.orientation}`;
  test(`device matrix: ${label} ${dev.width}x${dev.height}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const dir = `test-results/visual/${label}`;
    mkdirSync(dir, { recursive: true });
    const ctxA = await browser.newContext({
      viewport: { width: dev.width, height: dev.height },
      deviceScaleFactor: dev.dpr,
      isMobile: dev.mobile,
      hasTouch: dev.mobile,
      reducedMotion: 'no-preference',
    });
    const a = await ctxA.newPage();
    const problems: string[] = [];
    const pageErrors: string[] = [];
    a.on('pageerror', (e) => pageErrors.push(e.message));

    const check = async (name: string, scroll = false): Promise<void> => {
      for (const issue of await layoutIssues(a, { scroll })) problems.push(`${name}: ${issue}`);
    };
    const shot = async (name: string, opts: { scroll?: boolean } = {}): Promise<void> => {
      await a.screenshot({ path: `${dir}/${name}.png`, scale: 'css' });
      await check(name, opts.scroll ?? false);
    };
    const settle = (ms = 600): Promise<void> => a.waitForTimeout(ms);

    try {
      // ---- lobby with the create options
      if (!(await b.getByTestId('lobby-screen').count())) await login(b, 1);
      await login(a, 0);
      await expect(a.getByTestId('match-options')).toBeVisible();
      await a.getByTestId('opt-mode-standard').scrollIntoViewIfNeeded();
      await settle();
      await shot('01-lobby-options', { scroll: true });

      // ---- character select, then the spellbook step
      await a.getByTestId('lobby-create').click();
      await expect(b.getByTestId('lobby-join')).toBeVisible();
      await b.getByTestId('lobby-join').click();
      await expect(b.getByTestId('select-screen')).toBeVisible();
      await setSetupArena('volcanic_crater');
      await Promise.all([a.reload(), b.reload()]);
      await expect(a.getByTestId('select-screen')).toBeVisible();
      await expect(b.getByTestId('select-screen')).toBeVisible();
      await a.getByTestId('character-card-pyromancer').click();
      await b.getByTestId('character-card-frost_witch').click();
      await expect(a.getByTestId('character-card-pyromancer')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await settle(900);
      await shot('02-character-select', { scroll: true });
      await a.getByTestId('step-spellbook').click();
      await expect(a.getByTestId('spellbook')).toBeVisible();
      await settle();
      await shot('03-spellbook', { scroll: true });
      await a.getByTestId('spellbook-recommended').click();
      await expect(a.getByTestId('spellbook-counter')).toContainText('7/7');

      await a.getByTestId('ready-toggle').click();
      await readyUp(b);
      await expect(a.getByTestId('battle-screen')).toBeVisible();
      await expect(a.getByTestId('lock-in')).toBeVisible({ timeout: 20_000 });
      await expect(a.getByTestId('vs-splash')).toHaveCount(0, { timeout: 15_000 });
      await settle(1800);

      // ---- battle CHOOSE: drawer open, then a card raised
      await expect(a.getByTestId('battle-screen')).toHaveAttribute('data-stage', 'choose');
      await shot('04-battle-choose');
      await a.getByTestId('action-fireball').click();
      await expect(a.getByTestId('action-fireball')).toHaveAttribute('aria-pressed', 'true');
      await settle();
      await shot('05-card-raised');

      // ---- guess modal (round 1: eligible), then LOCKED / WAITING pill
      await a.getByTestId('lock-in').click();
      await expect(a.getByTestId('prediction-picker')).toBeVisible();
      await settle(700);
      await shot('06-guess-modal');
      await a.getByTestId('prediction-attack').click();
      await expect(a.getByTestId('own-locked')).toBeVisible();
      await settle(700);
      await expect(a.getByTestId('battle-screen')).toHaveAttribute('data-stage', 'locked');
      await shot('07-locked-waiting-pill');

      // ---- WATCH: B locks, A watches; sample frames for banner/HUD overlaps while it plays.
      const r1 = await roundText(a);
      expect(await pickAndLock(b)).toBe(true);
      await expect(a.getByTestId('battle-screen')).toHaveAttribute('data-stage', 'watch', {
        timeout: 15_000,
      });
      await settle(1300);
      await shot('08-watch-mid-choreography');
      let bannerShot = false;
      for (let i = 0; i < 24; i++) {
        if ((await a.getByTestId('battle-screen').getAttribute('data-stage')) !== 'watch') break;
        const banners = a.locator('[data-testid="event-banner"], [data-testid^="banner-"]');
        if ((await banners.count()) > 0) {
          if (!bannerShot) {
            bannerShot = true;
            await shot('08b-watch-banner');
          } else {
            await check('08b-watch-banner-sample');
          }
        }
        await a.waitForTimeout(250);
      }
      await expect.poll(async () => await roundText(a), { timeout: 30_000 }).not.toBe(r1);
      await expect(a.getByTestId('battle-screen')).toHaveAttribute('data-stage', 'choose', {
        timeout: 15_000,
      });
      await settle(900);

      // ---- info sheet
      await a.getByTestId('info-button').click();
      await expect(a.getByTestId('info-sheet')).toBeVisible();
      await settle(700);
      await shot('09-info-sheet');
      await a.getByTestId('info-close').click();
      await expect(a.getByTestId('info-sheet')).toHaveCount(0);

      // ---- hazard warning round (state patched on the _test DB)
      await patchActiveMatch((state) => {
        state.hazardWarning = { hazardId: 'eruption', onRound: 5 };
      });
      await Promise.all([a.reload(), b.reload()]);
      await expect(a.getByTestId('lock-in')).toBeVisible({ timeout: 20_000 });
      await settle(2200);
      await shot('10-hazard-warning');
      await a.getByTestId('info-button').click();
      await expect(a.getByTestId('info-hazard-warning')).toBeVisible();
      await settle(600);
      await shot('10b-hazard-info-sheet');
      await a.getByTestId('info-close').click();

      // ---- sudden death (state patched)
      await patchActiveMatch((state) => {
        state.hazardWarning = null;
        state.suddenDeath = true;
      });
      await Promise.all([a.reload(), b.reload()]);
      await expect(a.getByTestId('lock-in')).toBeVisible({ timeout: 20_000 });
      await expect(a.getByTestId('sudden-death-chip')).toBeVisible();
      await settle(2200);
      await shot('11-sudden-death');

      // ---- result screen: leave B on 1 HP and land a hit
      await patchActiveMatch((state) => {
        const p0 = state.players[0];
        const p1 = state.players[1];
        if (!p0 || !p1) throw new Error('players');
        p0.health = 40;
        p1.health = 1;
        p0.mana = 10;
        p1.mana = 10;
      });
      await Promise.all([a.reload(), b.reload()]);
      await expect(a.getByTestId('lock-in')).toBeVisible({ timeout: 20_000 });
      await settle(800);
      expect(await pickAndLock(a)).toBe(true);
      expect(await pickAndLock(b)).toBe(true);
      await expect(a.getByTestId('result-screen')).toBeVisible({ timeout: 40_000 });
      await settle(2600);
      await shot('12-result', { scroll: true });
      await expect(b.getByTestId('result-screen')).toBeVisible({ timeout: 20_000 });
      await a.getByTestId('back-to-lobby').click();
      await b.getByTestId('back-to-lobby').click();
      await expect(a.getByTestId('lobby-screen')).toBeVisible();
      await expect(b.getByTestId('lobby-screen')).toBeVisible();
    } finally {
      await ctxA.close();
    }
    expect(pageErrors, 'uncaught page errors').toEqual([]);
    allProblems.push(...problems.map((p) => `[${label}] ${p}`));
  });
}

test('layout assertions hold on every device, orientation and screen', () => {
  expect(allProblems).toEqual([]);
});
