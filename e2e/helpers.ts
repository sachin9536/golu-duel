import { mkdirSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import pg from 'pg';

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

/**
 * Presses Lock In. When the guess window opens (mobile redesign: it appears after Lock In when a
 * guess is possible) the action is sent through it: `guess` picks a category, null is "No guess".
 */
export async function lockIn(
  page: Page,
  guess: 'attack' | 'defence' | 'utility' | 'ultimate' | null = null,
): Promise<void> {
  const lock = page.getByTestId('lock-in');
  await lock.scrollIntoViewIfNeeded();
  await lock.click();
  const picker = page.getByTestId('prediction-picker');
  try {
    await picker.waitFor({ state: 'visible', timeout: 2000 });
  } catch {
    return; // not eligible for a guess: the action was sent at once
  }
  await page.getByTestId(guess === null ? 'prediction-none' : `prediction-${guess}`).click();
}

/** Picks the first affordable action (attacks first) and clicks lock-in. Returns false if it could not. */
export async function pickAndLock(page: Page): Promise<boolean> {
  for (const id of ATTACK_PRIORITY) {
    const btn = page.getByTestId(`action-${id}`);
    if ((await btn.count()) === 0) continue;
    if ((await btn.getAttribute('data-available')) !== 'true') continue;
    await btn.scrollIntoViewIfNeeded();
    await btn.click();
    await lockIn(page);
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

/** Spellbook step: pick the recommended seven through the UI, then press READY. */
export async function readyUp(page: Page): Promise<void> {
  await page.getByTestId('step-spellbook').click();
  await page.getByTestId('spellbook-recommended').click();
  await expect(page.getByTestId('spellbook-counter')).toContainText('7/7');
  await page.getByTestId('ready-toggle').click();
}

export const DB_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://golu:golu_local_dev_only@127.0.0.1:5432/golu_duel_test';

/** Test-only DB access: refuses anything that is not a *_test database. */
export async function withTestDb<T>(fn: (pool: pg.Pool) => Promise<T>): Promise<T> {
  expect(new URL(DB_URL).pathname).toMatch(/_test$/);
  const pool = new pg.Pool({ connectionString: DB_URL, max: 1 });
  try {
    return await fn(pool);
  } finally {
    await pool.end();
  }
}

/** Test-only: edits the active match's state_json (top-level state and players). */
export async function patchActiveMatch(
  patch: (state: Record<string, unknown> & { players: Record<string, unknown>[] }) => void,
): Promise<void> {
  await withTestDb(async (pool) => {
    const res = await pool.query<{
      id: string;
      state_json: Record<string, unknown> & { players: Record<string, unknown>[] };
    }>("select id, state_json from matches where status = 'active'");
    expect(res.rows).toHaveLength(1);
    const row = res.rows[0];
    if (!row) throw new Error('no active match');
    patch(row.state_json);
    await pool.query('update matches set state_json = $1 where id = $2', [
      JSON.stringify(row.state_json),
      row.id,
    ]);
  });
}

/** Test-only: sets the arena of the open setup match. */
export async function setSetupArena(arenaId: string): Promise<void> {
  await withTestDb(async (pool) => {
    const res = await pool.query("update matches set arena_id = $1 where status = 'setup'", [
      arenaId,
    ]);
    expect(res.rowCount).toBe(1);
  });
}

/** Test-only: moves the planning deadline of the active match into the past. */
export async function expireActiveDeadline(): Promise<void> {
  await withTestDb(async (pool) => {
    const res = await pool.query(
      `update match_rounds set deadline_at = now() - interval '2 seconds'
       where phase = 'planning' and deadline_at is not null
         and match_id in (select id from matches where status = 'active')`,
    );
    expect(res.rowCount).toBe(1);
  });
}

export interface LayoutIssue {
  kind: string;
  detail: string;
}

/**
 * Automated layout assertions for the current screen. Reports (never throws) so a caller can
 * collect everything and fail once with the full list:
 * - no horizontal overflow;
 * - interactive key elements are >= 44x44 and fully inside the viewport (`scroll` first scrolls
 *   them into view, for page-scrolling screens such as the lobby);
 * - no overlap between the HUD bars, drawer/lock button/pill, guess-modal buttons and banners
 *   (elements nested in one another are skipped);
 * - visible text in the key containers is at least 12px.
 */
export async function layoutIssues(page: Page, opts: { scroll?: boolean } = {}): Promise<string[]> {
  const found = await page.evaluate((scroll) => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const name = (el: Element): string =>
      el.getAttribute('data-testid') ?? el.getAttribute('aria-label') ?? el.tagName.toLowerCase();
    const shown = (el: Element): boolean => {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      for (let n: Element | null = el; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.display === 'none' || cs.visibility === 'hidden') return false;
        if (n.hasAttribute('hidden') || n.getAttribute('aria-hidden') === 'true') return false;
        if (Number(cs.opacity) < 0.05) return false;
      }
      return true;
    };
    // While locked or watching, the drawer is slid away on purpose (still in the DOM).
    const stage = document
      .querySelector('[data-testid="battle-screen"]')
      ?.getAttribute('data-stage');
    const drawerAway = stage === 'locked' || stage === 'watch';
    const drawerSel = '[data-testid="lock-in"], [data-testid^="action-"]';
    const all = (sel: string): Element[] =>
      Array.from(document.querySelectorAll(sel)).filter(
        (el) => shown(el) && !(drawerAway && el.matches(drawerSel)),
      );

    const sw = document.scrollingElement?.scrollWidth ?? 0;
    if (sw > vw) out.push(`horizontal overflow ${sw} > ${vw}`);

    // 1. Interactive targets.
    const tapped = [
      '[data-testid="lock-in"]',
      '[data-testid="info-button"]',
      '[data-testid="info-close"]',
      'button[data-testid^="prediction-"]',
      '[data-testid="guess-back"]',
      '[data-testid^="action-"][aria-pressed="true"]',
      '[data-testid="ready-toggle"]',
      '[data-testid="lobby-create"]',
      '[data-testid="lobby-join"]',
      '[data-testid="step-wizard"]',
      '[data-testid="step-spellbook"]',
      '[data-testid="spellbook-recommended"]',
      '[data-testid^="opt-mode-"][role="radio"]',
      '[data-testid^="opt-timer-"][role="radio"]',
      '[data-testid="rematch-button"]',
      '[data-testid="back-to-lobby"]',
    ].join(',');
    for (const el of all(tapped)) {
      const pinned = (): boolean => {
        for (let n: Element | null = el; n; n = n.parentElement) {
          const pos = getComputedStyle(n).position;
          if (pos === 'sticky' || pos === 'fixed') return true;
        }
        return false;
      };
      const r0 = el.getBoundingClientRect();
      const inside = r0.top >= -1 && r0.bottom <= vh + 1 && r0.left >= -1 && r0.right <= vw + 1;
      if (scroll && !inside && !pinned()) el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5)
        out.push(`${name(el)} too small ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1)
        out.push(
          `${name(el)} outside viewport (${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)} in ${vw}x${vh})`,
        );
    }
    // Scrollable grids/rows: size only (they may legitimately extend past the viewport).
    for (const el of all('[data-testid^="spell-"]:not([data-testid^="spell-locked"])')) {
      const r = el.getBoundingClientRect();
      if (el.tagName === 'BUTTON' && (r.width < 43.5 || r.height < 43.5))
        out.push(`${name(el)} too small ${Math.round(r.width)}x${Math.round(r.height)}`);
    }
    for (const el of all('[data-testid^="action-"][data-available]')) {
      const r = el.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5)
        out.push(`${name(el)} too small ${Math.round(r.width)}x${Math.round(r.height)}`);
    }

    // 2. Overlaps between HUD, drawer, pill, guess buttons and banners.
    const keyed = new Map<Element, string>();
    const add = (sel: string, group: string): void => {
      for (const el of all(sel)) keyed.set(el, group);
    };
    add('[data-testid^="player-panel-"]', 'hud');
    add('[data-testid="info-button"]', 'hud');
    add('[data-testid="sudden-death-chip"]', 'hud');
    add('[data-testid="turn-timer"]', 'hud');
    add('[data-testid="lock-in"]', 'drawer');
    add('[data-testid="own-locked"]', 'drawer');
    add('button[data-testid^="prediction-"]', 'guess');
    add('[data-testid="guess-back"]', 'guess');
    add('[data-testid="event-banner"], [data-testid^="banner-"]', 'banner');
    const list = Array.from(keyed.entries());
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        if (!a || !b) continue;
        if (a[0].contains(b[0]) || b[0].contains(a[0])) continue;
        const ra = a[0].getBoundingClientRect();
        const rb = b[0].getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 2 && h > 2)
          out.push(
            `overlap ${a[1]}:${name(a[0])} x ${b[1]}:${name(b[0])} (${Math.round(w)}x${Math.round(h)}px)`,
          );
      }
    }

    // 3. Minimum text size in the key containers.
    const roots = [
      'action-panel',
      'info-sheet',
      'prediction-picker',
      'own-locked',
      'opponent-locked',
      'player-panel-1',
      'player-panel-2',
      'event-banner',
      'select-screen',
      'lobby-screen',
      'result-screen',
    ].flatMap((id) => all(`[data-testid="${id}"]`));
    const banners = all('[data-testid^="banner-"]');
    const small = new Set<string>();
    for (const root of [...roots, ...banners]) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const txt = n.textContent?.trim();
        if (!txt) continue;
        const parent = n.parentElement;
        if (!parent || !shown(parent)) continue;
        const px = parseFloat(getComputedStyle(parent).fontSize);
        if (px < 11.95) small.add(`${px.toFixed(1)}px "${txt.slice(0, 24)}" in ${name(parent)}`);
      }
    }
    for (const s of small) out.push(`text below 12px: ${s}`);
    if (scroll) window.scrollTo(0, 0);
    return out;
  }, opts.scroll ?? false);
  return found;
}
