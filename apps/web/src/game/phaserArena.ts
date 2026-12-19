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
import type { ArenaController } from './types';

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

export async function createArenaController(
  container: HTMLElement,
  opts: {
    reducedMotion: boolean;
    stageMode?: StageMode | null;
    stageInsets?: Insets;
    onSfx?: (id: SfxId) => void;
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

  return {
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
      resetSafeBand();
      game.destroy(true);
      host.remove();
    },
  };
}
