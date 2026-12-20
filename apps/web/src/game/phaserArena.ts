/**
 * Lazy-loaded Phaser arena (code-split from the main bundle). Throws if Phaser cannot start,
 * in which case <Arena> falls back to the DOM arena so the game stays playable.
 */
import Phaser from 'phaser';
import type { MatchView, RoundResolutionView, Slot } from '@golu/shared';
import type { SfxId } from '../audio/sfx';
import { MAX_REDUCED_PLAN_MS, planResolution } from './choreography';
import { ARENA_H, ARENA_W, ArenaScene } from './arenaScene';
import { resetSafeBand, setSafeBand } from './fxMath';
import { themeFor } from './arenaThemes';
import { DEFAULT_INSETS, stageFrame, type Insets, type StageMode } from './stageFrame';
import type { ArenaController, CatSide } from './types';

const READY_TIMEOUT_MS = 5000;
const FONT_TIMEOUT_MS = 1500;

/** Waits (briefly) for the display font so Phaser text does not render in a fallback face. */
async function loadDisplayFont(): Promise<void> {
  try {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    await Promise.race([
      document.fonts.load('32px "Lilita One"'),
      new Promise<void>((resolve) => setTimeout(resolve, FONT_TIMEOUT_MS)),
    ]);
  } catch {
    /* fall back to the next font in the stack */
  }
}

export { stageScale } from './stageFrame';

function makeCatHit(kind: CatSide): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.tabIndex = -1;
  b.className = 'arena__cat-hit';
  b.dataset.testid = `cat-hit-${kind}`;
  b.setAttribute(
    'aria-label',
    kind === 'self' ? 'Pet your Savita Billi' : "Pet your opponent's Savita Billi",
  );
  Object.assign(b.style, {
    position: 'absolute',
    display: 'none',
    margin: '0',
    padding: '0',
    border: '0',
    borderRadius: '50%',
    background: 'transparent',
    cursor: 'pointer',
    outline: 'none',
    zIndex: '3',
    touchAction: 'manipulation',
  });
  b.style.setProperty('-webkit-tap-highlight-color', 'transparent');
  return b;
}

export async function createArenaController(
  container: HTMLElement,
  opts: {
    reducedMotion: boolean;
    stageMode?: StageMode | null;
    stageInsets?: Insets;
    onSfx?: (id: SfxId) => void;
    /** A cat was tapped/clicked (it is petted too). Purely cosmetic. */
    onCatTap?: (side: CatSide) => void;
  },
): Promise<ArenaController> {
  await loadDisplayFont();
  let markReady: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => {
    markReady = resolve;
  });
  const scene = new ArenaScene(
    () => {
      markReady();
    },
    (id) => {
      opts.onSfx?.(id);
    },
  );
  const host = document.createElement('div');
  host.className = 'arena__host';
  container.appendChild(host);
  let stageMode: StageMode | null = opts.stageMode ?? null;
  let insets: Insets | undefined = opts.stageInsets;
  let watching = false;
  let reduced = opts.reducedMotion;
  let frameKey = '';
  let lastMode: StageMode | null = null;
  /** Sizes and places the 800x450 host: CHOOSE leaves room for the HUD, WATCH fills the area. */
  const fitHost = (): void => {
    const cw = container.clientWidth;
    const ch = container.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const mode: StageMode = stageMode ?? (watching ? 'watch' : 'choose');
    const f = stageFrame(cw, ch, mode, insets ?? DEFAULT_INSETS[mode]);
    const key = [cw, ch, mode, f.left, f.top, f.width].join('/');
    if (key === frameKey) return;
    frameKey = key;
    const st = host.style;
    // Smooth slide/scale between phases; reduced motion snaps (the HUD fades instead).
    const animateMove = !reduced && lastMode !== null && lastMode !== mode;
    lastMode = mode;
    st.transition = !animateMove
      ? 'none'
      : 'width 360ms cubic-bezier(0.22,1,0.36,1), height 360ms cubic-bezier(0.22,1,0.36,1), left 360ms cubic-bezier(0.22,1,0.36,1), top 360ms cubic-bezier(0.22,1,0.36,1)';
    st.position = 'absolute';
    st.bottom = 'auto';
    st.transform = 'none';
    st.width = `${String(Math.round(f.width))}px`;
    st.height = `${String(Math.round(f.height))}px`;
    st.left = `${String(Math.round(f.left))}px`;
    st.top = `${String(Math.round(f.top))}px`;
    setSafeBand(f.visibleX.min, f.visibleX.max);
    scene.setLayout(f.layout === 'tall');
  };
  fitHost();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: host,
    width: ARENA_W,
    height: ARENA_H,
    backgroundColor: '#1b1035',
    banner: false,
    audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false, gamepad: false },
    // The host element is sized by fitHost(); CSS stretches the canvas to it (no Phaser fit lag).
    scale: { mode: Phaser.Scale.NONE, autoCenter: Phaser.Scale.NO_CENTER },
    scene,
  });
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      ready,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(new Error('Phaser scene did not start'));
        }, READY_TIMEOUT_MS);
      }),
    ]);
  } catch (err) {
    game.destroy(true);
    host.remove();
    throw err;
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
  scene.setReduced(opts.reducedMotion);
  fitHost();

  const observer =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          fitHost();
          game.scale.refresh();
        })
      : null;
  observer?.observe(container);
  const onOrientation = (): void => {
    fitHost();
    game.scale.refresh();
  };
  window.addEventListener('orientationchange', onOrientation);

  let pending = 0;
  let destroyed = false;

  // Tap targets over the two cats (DOM, so the canvas stays input-free and touches elsewhere are
  // untouched). They follow the cats every frame and are inert while a resolution plays.
  const hitEls: Record<'left' | 'right', HTMLButtonElement> = {
    left: makeCatHit('self'),
    right: makeCatHit('opponent'),
  };
  const hitKey: Record<'left' | 'right', string> = { left: '', right: '' };
  const syncHits = (): void => {
    if (destroyed) return;
    const kx = host.clientWidth / ARENA_W;
    const ky = host.clientHeight / ARENA_H;
    if (!(kx > 0) || !(ky > 0)) return;
    for (const spot of scene.getCatSpots()) {
      const size = Math.max(48, 74 * kx);
      const key = spot.busy
        ? 'off'
        : [spot.x * kx, spot.y * ky, size].map((n) => String(Math.round(n))).join('/');
      if (key === hitKey[spot.side]) continue;
      hitKey[spot.side] = key;
      const st = hitEls[spot.side].style;
      if (spot.busy) {
        st.display = 'none';
        continue;
      }
      st.display = 'block';
      st.width = `${String(size)}px`;
      st.height = `${String(size)}px`;
      st.left = `${String(Math.round(spot.x * kx - size / 2))}px`;
      st.top = `${String(Math.round(spot.y * ky - size / 2))}px`;
    }
  };
  const pet = (side: CatSide): void => {
    scene.petCat(side === 'self' ? 'left' : 'right');
  };
  for (const side of ['left', 'right'] as const) {
    const el = hitEls[side];
    const kind: CatSide = side === 'left' ? 'self' : 'opponent';
    el.addEventListener('click', () => {
      el.blur();
      pet(kind);
      opts.onCatTap?.(kind);
    });
    host.appendChild(el);
  }
  game.events.on(Phaser.Core.Events.POST_STEP, syncHits);

  return {
    petCat(side: CatSide): void {
      if (!destroyed) pet(side);
    },
    async playResolution(resolution: RoundResolutionView, viewerSlot: Slot): Promise<void> {
      // If we are falling behind (e.g. the tab was hidden), skip straight to the snapshot.
      if (destroyed || pending > 1) return;
      pending += 1;
      if (stageMode === null) {
        watching = true;
        fitHost();
      }
      try {
        await scene.runPlan(
          planResolution(resolution, viewerSlot, reduced ? MAX_REDUCED_PLAN_MS : undefined),
        );
      } finally {
        pending -= 1;
        if (pending === 0 && watching) {
          watching = false;
          fitHost();
        }
      }
    },
    setSnapshot(view: MatchView): void {
      if (destroyed) return;
      const sky = themeFor(view.arena.id).sky;
      const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`;
      container.style.background = `linear-gradient(180deg, ${css(sky[0])} 0%, ${css(sky[1])} 55%, ${css(sky[2])} 100%)`;
      scene.setSnapshot(view);
    },
    setReducedMotion(r: boolean): void {
      reduced = r;
      if (!destroyed) scene.setReduced(reduced);
    },
    setStageMode(mode: StageMode | null, nextInsets?: Insets): void {
      stageMode = mode;
      insets = nextInsets;
      if (!destroyed) fitHost();
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      observer?.disconnect();
      window.removeEventListener('orientationchange', onOrientation);
      game.events.off(Phaser.Core.Events.POST_STEP, syncHits);
      resetSafeBand();
      game.destroy(true);
      host.remove();
    },
  };
}
