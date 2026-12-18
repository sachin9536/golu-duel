/**
 * Lazy-loaded Phaser arena (code-split from the main bundle). Throws if Phaser cannot start,
 * in which case <Arena> falls back to the DOM arena so the game stays playable.
 */
import Phaser from 'phaser';
import type { MatchView, RoundResolutionView, Slot } from '@golu/shared';
import type { SfxId } from '../audio/sfx';
import { MAX_REDUCED_PLAN_MS, planResolution } from './choreography';
import { ARENA_H, ARENA_W, ArenaScene } from './arenaScene';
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

/**
 * The 800x450 world is scaled to fill its container: cover when the aspect allows it, but never
 * so far that the wizards (x 205 / 595) or their heads are cropped. Any leftover space is filled by
 * the CSS sky gradient and a soft edge mask, so there are no black bands.
 */
export function stageScale(cw: number, ch: number): number {
  const fit = Math.min(cw / ARENA_W, ch / ARENA_H);
  const cover = Math.max(cw / ARENA_W, ch / ARENA_H);
  return Math.max(fit, Math.min(cover, cw / (cw < ch ? 570 : 640), ch / 370));
}

export async function createArenaController(
  container: HTMLElement,
  opts: { reducedMotion: boolean; onSfx?: (id: SfxId) => void },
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
  const fitHost = (): void => {
    const cw = container.clientWidth;
    const ch = container.clientHeight;
    if (cw <= 0 || ch <= 0) return;
    const k = stageScale(cw, ch);
    host.style.width = `${String(Math.round(ARENA_W * k))}px`;
    host.style.height = `${String(Math.round(ARENA_H * k))}px`;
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
  let reduced = opts.reducedMotion;

  return {
    async playResolution(resolution: RoundResolutionView, viewerSlot: Slot): Promise<void> {
      // If we are falling behind (e.g. the tab was hidden), skip straight to the snapshot.
      if (destroyed || pending > 1) return;
      pending += 1;
      try {
        await scene.runPlan(
          planResolution(resolution, viewerSlot, reduced ? MAX_REDUCED_PLAN_MS : undefined),
        );
      } finally {
        pending -= 1;
      }
    },
    setSnapshot(view: MatchView): void {
      if (!destroyed) scene.setSnapshot(view);
    },
    setReducedMotion(r: boolean): void {
      reduced = r;
      if (!destroyed) scene.setReduced(reduced);
    },
    destroy(): void {
      if (destroyed) return;
      destroyed = true;
      observer?.disconnect();
      window.removeEventListener('orientationchange', onOrientation);
      game.destroy(true);
      host.remove();
    },
  };
}
