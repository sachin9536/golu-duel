/**
 * Shared Phaser effect helpers: one-time generated particle textures, a capped particle spawner,
 * rings, flashes and big stroked floating text. Pure presentation; no rules.
 */
import Phaser from 'phaser';
import { ParticleBudget, clampToSafeX } from './fxMath';
import { Pen } from './pen';

export const DISPLAY_FONT = '"Lilita One", "Nunito", system-ui, sans-serif';

export const TEX = {
  dot: 'fx_dot',
  spark: 'fx_spark',
  shard: 'fx_shard',
  heart: 'fx_heart',
  coin: 'fx_coin',
  drop: 'fx_drop',
  ring: 'fx_ring',
  vignette: 'fx_vignette',
} as const;

function makeGfx(scene: Phaser.Scene): Phaser.GameObjects.Graphics {
  return scene.make.graphics({ x: 0, y: 0 }, false);
}

/** Generates the shared particle textures once per game (cheap: 8 tiny textures). */
export function ensureFxTextures(scene: Phaser.Scene): void {
  const tx = scene.textures;
  if (tx.exists(TEX.dot)) return;
  const gen = (key: string, w: number, h: number, draw: (pen: Pen) => void): void => {
    const g = makeGfx(scene);
    draw(new Pen(g));
    g.generateTexture(key, w, h);
    g.destroy();
  };
  gen(TEX.dot, 64, 64, (p) => {
    for (let i = 0; i < 18; i += 1) p.fill(0xffffff, 0.07).circle(32, 32, 32 * (1 - i / 18));
    p.fill(0xffffff, 0.6).circle(32, 32, 7);
  });
  gen(TEX.spark, 48, 48, (p) => {
    p.fill(0xffffff, 1).poly([
      [24, 0],
      [29, 19],
      [48, 24],
      [29, 29],
      [24, 48],
      [19, 29],
      [0, 24],
      [19, 19],
    ]);
  });
  gen(TEX.shard, 24, 40, (p) => {
    p.fill(0xffffff, 1).poly([
      [12, 0],
      [24, 22],
      [12, 40],
      [0, 22],
    ]);
    p.fill(0xdddddd, 1).poly([
      [12, 0],
      [24, 22],
      [12, 22],
    ]);
  });
  gen(TEX.heart, 40, 36, (p) => {
    p.fill(0xffffff, 1).circle(12, 12, 11).circle(28, 12, 11);
    p.tri([1, 16], [39, 16], [20, 36]);
  });
  gen(TEX.coin, 28, 28, (p) => {
    p.fill(0xb8860b, 1).circle(14, 14, 13);
    p.fill(0xffcf3f, 1).circle(14, 14, 10);
    p.fill(0xfff3b0, 1).circle(11, 11, 4);
    p.line(2, 0xb8860b, 1).seg([14, 7], [14, 21]);
  });
  gen(TEX.drop, 20, 32, (p) => {
    p.fill(0xffffff, 1).circle(10, 22, 9);
    p.tri([10, 0], [1.5, 20], [18.5, 20]);
  });
  gen(TEX.ring, 128, 128, (p) => {
    p.line(10, 0xffffff, 0.25).ring(64, 64, 58);
    p.line(5, 0xffffff, 1).ring(64, 64, 58);
  });
  if (!tx.exists(TEX.vignette)) {
    const canvas = tx.createCanvas(TEX.vignette, 256, 144);
    const ctx = canvas?.getContext();
    if (canvas && ctx) {
      const grad = ctx.createRadialGradient(128, 72, 40, 128, 72, 150);
      grad.addColorStop(0, 'rgba(120,0,24,0)');
      grad.addColorStop(0.6, 'rgba(150,0,30,0.45)');
      grad.addColorStop(1, 'rgba(90,0,20,0.95)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 144);
      canvas.refresh();
    }
  }
}

export interface BurstOpts {
  tex?: string;
  tint: number | number[];
  count: number;
  speed: [number, number];
  life: number | [number, number];
  scale: [number, number];
  alpha?: [number, number];
  gravity?: number;
  angle?: [number, number];
  blend?: 'ADD' | 'NORMAL';
  depth?: number;
  spin?: boolean;
}

export interface TrailOpts {
  tex?: string;
  tint: number | number[];
  /** Milliseconds between emissions. */
  every: number;
  life: number;
  scale: [number, number];
  alpha?: [number, number];
  speed?: [number, number];
  gravity?: number;
  blend?: 'ADD' | 'NORMAL';
  depth?: number;
  quantity?: number;
}

export interface FloatOpts {
  color: string;
  stroke?: string;
  size?: number;
  /** Fade only (reduced motion). */
  still?: boolean;
  depth?: number;
  holdMs?: number;
}

type EmitterConfig = Phaser.Types.GameObjects.Particles.ParticleEmitterConfig;

export class Fx {
  readonly budget = new ParticleBudget(150);
  private readonly emitters = new Set<Phaser.GameObjects.Particles.ParticleEmitter>();

  constructor(private readonly scene: Phaser.Scene) {}

  private lifeOf(life: number | [number, number]): number {
    return typeof life === 'number' ? life : Math.max(life[0], life[1]);
  }

  private track(
    em: Phaser.GameObjects.Particles.ParticleEmitter,
    ttl: number,
  ): Phaser.GameObjects.Particles.ParticleEmitter {
    this.emitters.add(em);
    this.scene.time.delayedCall(ttl, () => {
      this.emitters.delete(em);
      em.destroy();
    });
    return em;
  }

  burst(x: number, y: number, o: BurstOpts): void {
    const maxLife = this.lifeOf(o.life);
    const n = this.budget.reserve(o.count, maxLife, performance.now());
    if (n <= 0) return;
    const config: EmitterConfig = {
      emitting: false,
      speed: { min: o.speed[0], max: o.speed[1] },
      angle: o.angle ? { min: o.angle[0], max: o.angle[1] } : { min: 0, max: 360 },
      scale: { start: o.scale[0], end: o.scale[1] },
      alpha: { start: o.alpha?.[0] ?? 1, end: o.alpha?.[1] ?? 0 },
      lifespan: typeof o.life === 'number' ? o.life : { min: o.life[0], max: o.life[1] },
      gravityY: o.gravity ?? 0,
      tint: o.tint,
      blendMode: o.blend ?? 'ADD',
      ...(o.spin ? { rotate: { min: 0, max: 360 } } : {}),
    };
    const em = this.scene.add.particles(x, y, o.tex ?? TEX.dot, config).setDepth(o.depth ?? 40);
    em.explode(n);
    this.track(em, maxLife + 120);
  }

  /** Continuous trail behind a moving object. Returns a stopper. */
  trail(
    follow: Phaser.GameObjects.Components.Transform & Phaser.GameObjects.GameObject,
    o: TrailOpts,
    durationMs: number,
  ): () => void {
    const quantity = o.quantity ?? 1;
    const needed = Math.ceil(o.life / o.every) * quantity;
    const granted = this.budget.reserve(needed, durationMs + o.life, performance.now());
    if (granted <= 0) return () => undefined;
    const every = o.every * Math.max(1, needed / granted);
    const config: EmitterConfig = {
      follow,
      frequency: every,
      quantity,
      speed: o.speed ? { min: o.speed[0], max: o.speed[1] } : 0,
      scale: { start: o.scale[0], end: o.scale[1] },
      alpha: { start: o.alpha?.[0] ?? 0.9, end: o.alpha?.[1] ?? 0 },
      lifespan: o.life,
      gravityY: o.gravity ?? 0,
      tint: o.tint,
      blendMode: o.blend ?? 'ADD',
    };
    const em = this.scene.add.particles(0, 0, o.tex ?? TEX.dot, config).setDepth(o.depth ?? 34);
    this.emitters.add(em);
    let stopped = false;
    const stop = (): void => {
      if (stopped) return;
      stopped = true;
      em.stop();
      this.scene.time.delayedCall(o.life + 100, () => {
        this.emitters.delete(em);
        em.destroy();
      });
    };
    this.scene.time.delayedCall(durationMs, stop);
    return stop;
  }

  /** Expanding ring (shockwave / pulse). */
  ring(
    x: number,
    y: number,
    color: number,
    toScale: number,
    durationMs: number,
    opts: { fromScale?: number; depth?: number; squash?: number; alpha?: number } = {},
  ): void {
    const img = this.scene.add
      .image(x, y, TEX.ring)
      .setTint(color)
      .setDepth(opts.depth ?? 38)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(opts.alpha ?? 0.95)
      .setScale(opts.fromScale ?? 0.1);
    const squash = opts.squash ?? 1;
    this.scene.tweens.add({
      targets: img,
      scaleX: toScale,
      scaleY: toScale * squash,
      alpha: 0,
      duration: durationMs,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        img.destroy();
      },
    });
  }

  /** A soft additive glow that pops and fades. */
  glow(x: number, y: number, color: number, scale: number, durationMs: number, depth = 36): void {
    const img = this.scene.add
      .image(x, y, TEX.dot)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(depth)
      .setScale(scale * 0.3)
      .setAlpha(0.95);
    this.scene.tweens.add({
      targets: img,
      scale,
      alpha: 0,
      duration: durationMs,
      ease: 'Quad.easeOut',
      onComplete: () => {
        img.destroy();
      },
    });
  }

  /** Full-screen colour flash. */
  flash(color: number, alpha: number, durationMs: number, depth = 70): void {
    const r = this.scene.add
      .rectangle(400, 225, 1000, 600, color, alpha)
      .setDepth(depth)
      .setScrollFactor(0);
    this.scene.tweens.add({
      targets: r,
      alpha: 0,
      duration: durationMs,
      onComplete: () => {
        r.destroy();
      },
    });
  }

  /** Big stroked floating number/word: pops in, floats up, fades. */
  float(x: number, y: number, text: string, o: FloatOpts): Phaser.GameObjects.Text {
    const size = o.size ?? 34;
    const t = this.scene.add
      .text(x, y, text, {
        fontFamily: DISPLAY_FONT,
        fontSize: `${size}px`,
        color: o.color,
        stroke: o.stroke ?? '#1b1035',
        strokeThickness: Math.max(5, Math.round(size / 5)),
        shadow: { offsetX: 0, offsetY: 3, color: '#000000', blur: 0, fill: true, stroke: true },
      })
      .setOrigin(0.5)
      .setDepth(o.depth ?? 60);
    t.setX(clampToSafeX(x, t.width / 2));
    if (o.still) {
      t.setAlpha(0);
      this.scene.tweens.add({
        targets: t,
        alpha: 1,
        duration: 150,
        yoyo: true,
        hold: o.holdMs ?? 700,
        onComplete: () => {
          t.destroy();
        },
      });
      return t;
    }
    t.setScale(0.2);
    this.scene.tweens.add({ targets: t, scale: 1.25, duration: 160, ease: 'Back.easeOut' });
    this.scene.tweens.add({ targets: t, scale: 1, delay: 160, duration: 140 });
    this.scene.tweens.add({
      targets: t,
      y: y - 70,
      x: x + Phaser.Math.Between(-14, 14),
      duration: 1300,
      ease: 'Cubic.easeOut',
    });
    this.scene.tweens.add({
      targets: t,
      alpha: 0,
      delay: 800,
      duration: 500,
      onComplete: () => {
        t.destroy();
      },
    });
    return t;
  }

  destroy(): void {
    for (const em of this.emitters) em.destroy();
    this.emitters.clear();
    this.budget.clear();
  }
}
