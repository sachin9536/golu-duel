import { mkdirSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';

export const USERS = [
  { username: process.env.E2E_USER1 ?? '', password: process.env.E2E_PASS1 ?? '' },
  { username: process.env.E2E_USER2 ?? '', password: process.env.E2E_PASS2 ?? '' },
] as const;

export const VIEWPORTS = [
  { name: '360x740', width: 360, height: 740 },
  { name: '740x360', width: 740, height: 360 },
  { name: '390x844', width: 390, height: 844 },
  { name: '1280x800', width: 1280, height: 800 },
] as const;

export const SCREEN_DIR = 'test-results/screens';

export async function login(page: Page, who: 0 | 1): Promise<void> {
  await page.goto('/');
  await page.getByTestId('login-username').fill(USERS[who].username);
  await page.getByTestId('login-password').fill(USERS[who].password);
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('lobby-screen')).toBeVisible();
}

/** Asserts no horizontal overflow and >=44px tall visible buttons, then screenshots. */
export async function checkLayout(
  page: Page,
  label: string,
  opts: { buttons?: string[]; tag: string },
): Promise<void> {
  mkdirSync(SCREEN_DIR, { recursive: true });
  const original = page.viewportSize() ?? { width: 1280, height: 800 };
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(250);
    const overflow = await page.evaluate(() => {
      const el = document.scrollingElement;
      return { scrollWidth: el?.scrollWidth ?? 0, innerWidth: window.innerWidth };
    });
    expect(
      overflow.scrollWidth,
      `${label} @${vp.name}: horizontal overflow (${overflow.scrollWidth} > ${overflow.innerWidth})`,
    ).toBeLessThanOrEqual(overflow.innerWidth);
    for (const id of opts.buttons ?? []) {
      const loc = page.getByTestId(id).first();
      await loc.scrollIntoViewIfNeeded();
      await expect(loc, `${label} @${vp.name}: ${id} visible`).toBeVisible();
      const box = await loc.boundingBox();
      expect(box, `${label} @${vp.name}: ${id} has a box`).not.toBeNull();
      expect(box?.height ?? 0, `${label} @${vp.name}: ${id} height`).toBeGreaterThanOrEqual(44);
    }
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.screenshot({ path: `${SCREEN_DIR}/${opts.tag}-${vp.name}.png`, fullPage: true });
  }
  await page.setViewportSize(original);
  await page.waitForTimeout(200);
}

const ATTACK_PRIORITY = [
  'fireball',
  'lightning_bolt',
  'ice_shard',
  'water_surge',
  'shadow_drain',
  'dodge',
  'stone_wall',
  'counterspell',
];

/** Picks the first affordable action (attacks first) and clicks lock-in. Returns false if it could not. */
export async function pickAndLock(page: Page): Promise<boolean> {
  for (const id of ATTACK_PRIORITY) {
    const btn = page.getByTestId(`action-${id}`);
    if ((await btn.count()) === 0) continue;
    if ((await btn.getAttribute('data-available')) !== 'true') continue;
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    const lock = page.getByTestId('lock-in');
    await lock.scrollIntoViewIfNeeded();
    await lock.click();
    return true;
  }
  return false;
}

export async function roundText(page: Page): Promise<string> {
  return (await page.getByTestId('round-indicator').textContent()) ?? '';
}

/** Plays rounds on both pages until the result screen shows on both. Returns rounds played. */
export async function playToResult(a: Page, b: Page, maxRounds = 40): Promise<number> {
  let rounds = 0;
  for (let i = 0; i < maxRounds; i++) {
    if ((await a.getByTestId('result-screen').count()) > 0) break;
    const before = await roundText(a);
    await Promise.all(
      [a, b].map(async (p) => {
        if ((await p.getByTestId('result-screen').count()) > 0) return;
        await expect(p.getByTestId('lock-in')).toBeVisible();
        const locked = (await p.getByTestId('own-locked').count()) > 0;
        if (!locked) expect(await pickAndLock(p)).toBe(true);
      }),
    );
    rounds++;
    await expect
      .poll(
        async () =>
          (await a.getByTestId('result-screen').count()) > 0 || (await roundText(a)) !== before,
        { timeout: 30_000 },
      )
      .toBe(true);
  }
  await expect(a.getByTestId('result-screen')).toBeVisible({ timeout: 15_000 });
  await expect(b.getByTestId('result-screen')).toBeVisible({ timeout: 15_000 });
  return rounds;
}
