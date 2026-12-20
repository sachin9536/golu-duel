/**
 * Phaser side of Savita Billi's extras: speech bubbles, the three claw strokes of the paw-slash and
 * the hearts of a petting. Decisions live in catSpeech.ts / pawSlashSpec.ts.
 */
import type Phaser from 'phaser';
import { DISPLAY_FONT, TEX } from './fx';
import type { Fx } from './fx';
import { clampToSafeX } from './fxMath';
import type { CatRig } from './catArt';
import { SPEECH_HOLD_MS } from './catSpeech';
import { slashStrokes, strokeProgress, type Vec } from './pawSlashSpec';
import { Pen } from './pen';

/** One bubble at a time; it follows its cat. */
export class CatBubbles {
  private current: {
    c: Phaser.GameObjects.Container;
    cat: CatRig;
    halfW: number;
  } | null = null;

  constructor(private readonly scene: Phaser.Scene) {}

  show(cat: CatRig, text: string, reduced: boolean): void {
    this.clear();
    const label = this.scene.add
      .text(0, 0, text, {
        fontFamily: DISPLAY_FONT,
        fontSize: '16px',
        color: '#2a1a22',
        align: 'center',
      })
      .setOrigin(0.5);
    const w = Math.max(48, label.width + 22);
    const h = 28;
    const g = this.scene.add.graphics();
    const p = new Pen(g);
    p.fill(0x000000, 0.18).rrect(-w / 2 + 2, -h / 2 + 3, w, h, 12);
    p.fill(0xffffff, 0.97).rrect(-w / 2, -h / 2, w, h, 12);
    p.fill(0xffffff, 0.97).tri([-6, h / 2 - 1], [6, h / 2 - 1], [0, h / 2 + 8]);
    p.line(2, 0xffb3d9, 1).rrectStroke(-w / 2, -h / 2, w, h, 12);
    label.setY(-1);
    const c = this.scene.add.container(0, 0, [g, label]).setDepth(88).setAlpha(0);
    const entry = { c, cat, halfW: w / 2 };
    this.current = entry;
    this.follow();
    if (reduced) {
      this.scene.tweens.add({ targets: c, alpha: 1, duration: 140 });
    } else {
      c.setScale(0.4);
      this.scene.tweens.add({
        targets: c,
        alpha: 1,
        scale: 1,
        duration: 170,
        ease: 'Back.easeOut',
      });
    }
    this.scene.tweens.add({
      targets: c,
      alpha: 0,
      delay: SPEECH_HOLD_MS - 320,
      duration: 320,
      onComplete: () => {
        c.destroy();
        if (this.current === entry) this.current = null;
      },
    });
  }

  /** Keep the bubble above its (possibly leaping) cat. */
  follow(): void {
    const cur = this.current;
    if (!cur) return;
    const { root } = cur.cat;
    cur.c.setPosition(clampToSafeX(root.x, cur.halfW), root.y - 86);
  }

  clear(): void {
    if (!this.current) return;
    this.scene.tweens.killTweensOf(this.current.c);
    this.current.c.destroy();
    this.current = null;
  }

  destroy(): void {
    this.clear();
  }
}

/**
 * Three diagonal claw strokes raked across the face. Resolves when the last has faded.
 * `reduced`: a single still claw-mark flash instead of the animated strokes.
 */
export function clawStrokes(
  scene: Phaser.Scene,
  fx: Fx,
  face: Vec,
  dir: 1 | -1,
  slashMs: number,
  reduced: boolean,
  onStroke?: (i: number) => void,
): Promise<void> {
  const strokes = slashStrokes(face, dir);
  const g = scene.add.graphics().setDepth(56);
  const total = slashMs * 1.45;
  const fired = new Set<number>();
  return new Promise((resolve) => {
    const proxy = { u: 0 };
    scene.tweens.add({
      targets: proxy,
      u: 1.45,
      duration: total,
      ease: 'Linear',
      onUpdate: () => {
        g.clear();
        strokes.forEach((s, i) => {
          const { draw, alpha } = strokeProgress(s.delay, proxy.u);
          if (alpha <= 0) return;
          if (!fired.has(i)) {
            fired.add(i);
            onStroke?.(i);
            const tip = { x: s.to.x, y: s.to.y };
            fx.burst(tip.x, tip.y, {
              tex: TEX.spark,
              tint: [0xffffff, 0xff9ad0],
              count: 4,
              speed: [40, 140],
              life: 320,
              scale: [0.45, 0],
              depth: 57,
            });
          }
          const x = s.from.x + (s.to.x - s.from.x) * (reduced ? 1 : draw);
          const y = s.from.y + (s.to.y - s.from.y) * (reduced ? 1 : draw);
          g.lineStyle(s.width + 5, 0xff6fb5, alpha * 0.38).lineBetween(s.from.x, s.from.y, x, y);
          g.lineStyle(s.width, 0xffffff, alpha).lineBetween(s.from.x, s.from.y, x, y);
        });
      },
      onComplete: () => {
        g.destroy();
        resolve();
      },
    });
  });
}

/** A few hearts drifting up from a petted cat (none in Calm: a single still heart instead). */
export function petHearts(fx: Fx, cat: CatRig, reduced: boolean): void {
  const { x, y } = cat.root;
  if (reduced) {
    fx.float(x, y - 80, '♥', { color: '#ff8fc8', size: 26, still: true, holdMs: 500 });
    return;
  }
  fx.burst(x + cat.root.scaleX * 10, y - 52, {
    tex: TEX.heart,
    tint: [0xff7fb8, 0xffb3d9, 0xff5a9a],
    count: 4,
    speed: [22, 58],
    life: [800, 1200],
    scale: [0.5, 0.1],
    gravity: -30,
    angle: [-130, -50],
    blend: 'NORMAL',
  });
}
