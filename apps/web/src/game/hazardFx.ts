/**
 * Phaser layer for rules 2.1.0: hazard omens (ambient, while a hazard is announced), hazard trigger
 * effects, combo pops and the sudden-death helpers. Pure data and math live in hazardSpec.ts.
 */
import Phaser from 'phaser';
import type { HazardId } from '@golu/combat-engine';
import { STATUS_DISPLAY } from '@golu/shared';
import type { Side, VisualStep } from './choreography';
import { TEX } from './fx';
import {
  comboVisual,
  hazardVisual,
  omenPoint,
  omenPulse,
  tideLevel,
  type HazardVisual,
  type OmenKind,
} from './hazardSpec';
import type { ArenaCtx } from './spellFx';

// ------------------------------------------------------------------ omen (ambient)

const OMEN_COUNT: Readonly<Record<OmenKind, number>> = {
  volcano_smoke: 12,
  blizzard_clouds: 9,
  spirits_circle: 10,
  storm_clouds: 8,
  trumpets: 14,
  tide_rising: 16,
};

/** Dark soft puffs use normal blending; light/glowing motes add. */
const OMEN_NORMAL_BLEND: ReadonlySet<OmenKind> = new Set([
  'volcano_smoke',
  'blizzard_clouds',
  'storm_clouds',
]);

export class HazardOmen {
  private visual: HazardVisual | null = null;
  private objs: Phaser.GameObjects.GameObject[] = [];
  private puffs: Phaser.GameObjects.Image[] = [];
  private overlay: Phaser.GameObjects.Rectangle | null = null;
  private water: Phaser.GameObjects.Rectangle | null = null;
  private flash: Phaser.GameObjects.Rectangle | null = null;
  private animate = true;
  private startedAt = -1;

  constructor(private readonly scene: Phaser.Scene) {}

  get active(): HazardId | null {
    return this.hazardId;
  }
  private hazardId: HazardId | null = null;

  setOmen(id: HazardId | null, animate: boolean): void {
    if (id === this.hazardId && animate === this.animate) return;
    this.clear();
    this.hazardId = id;
    this.animate = animate;
    this.startedAt = -1;
    if (!id) return;
    const v = hazardVisual(id);
    this.visual = v;
    this.overlay = this.scene.add
      .rectangle(400, 225, 1200, 700, v.overlayColor, v.overlay)
      .setDepth(45)
      .setScrollFactor(0);
    this.objs.push(this.overlay);
    const kind = v.omen;
    if (kind === 'tide_rising') {
      this.water = this.scene.add
        .rectangle(400, 450, 1200, 160, 0x2a8ae0, 0.28)
        .setOrigin(0.5, 0)
        .setDepth(44)
        .setScrollFactor(0);
      this.objs.push(this.water);
    }
    if (kind === 'storm_clouds') {
      this.flash = this.scene.add
        .rectangle(400, 225, 1200, 700, 0xfff6a8, 0)
        .setDepth(46)
        .setScrollFactor(0)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.objs.push(this.flash);
    }
    const n = animate ? OMEN_COUNT[kind] : Math.ceil(OMEN_COUNT[kind] / 2);
    const normal = OMEN_NORMAL_BLEND.has(kind);
    const cloudy = kind === 'blizzard_clouds' || kind === 'storm_clouds';
    for (let i = 0; i < n; i += 1) {
      const img = this.scene.add
        .image(0, 0, kind === 'trumpets' || kind === 'spirits_circle' ? TEX.spark : TEX.dot)
        .setTint(
          kind === 'storm_clouds'
            ? 0x252a4a
            : kind === 'blizzard_clouds'
              ? 0xdff2ff
              : kind === 'volcano_smoke'
                ? i % 3 === 0
                  ? 0xff7a2f
                  : 0x4a4048
                : i % 2
                  ? v.color
                  : v.accent,
        )
        .setDepth(kind === 'tide_rising' ? 45 : 46)
        .setScrollFactor(0)
        .setBlendMode(normal ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD);
      if (cloudy) img.setScale(1, 0.55);
      this.puffs.push(img);
      this.objs.push(img);
    }
    this.update(this.scene.time.now);
  }

  update(timeMs: number): void {
    const v = this.visual;
    if (!v) return;
    if (this.startedAt < 0) this.startedAt = timeMs;
    const t = this.animate ? timeMs / 1000 : 0;
    const age = this.animate ? (timeMs - this.startedAt) / 1000 : 6;
    const n = this.puffs.length;
    const kind = v.omen;
    this.puffs.forEach((img, i) => {
      const p = omenPoint(kind, i, n, t);
      const cloudy = kind === 'blizzard_clouds' || kind === 'storm_clouds';
      img
        .setPosition(p.x, p.y)
        .setAlpha(this.animate ? p.alpha : p.alpha * 0.7)
        .setScale(cloudy ? p.scale : p.scale, cloudy ? p.scale * 0.55 : p.scale);
    });
    if (this.overlay)
      this.overlay.setAlpha(
        v.overlay * (this.animate ? omenPulse(t) * (0.6 + 0.4 * Math.min(1, age / 2)) : 1),
      );
    if (this.water) {
      const top = tideLevel(this.animate ? age : 6);
      this.water.setPosition(400, top);
    }
    if (this.flash && this.animate) {
      // a quick double flicker every ~4 s
      const c = (t % 4.2) / 4.2;
      this.flash.setAlpha(c > 0.9 && c < 0.93 ? 0.35 : c > 0.95 && c < 0.965 ? 0.22 : 0);
    }
  }

  private clear(): void {
    for (const o of this.objs) o.destroy();
    this.objs = [];
    this.puffs = [];
    this.overlay = null;
    this.water = null;
    this.flash = null;
    this.visual = null;
  }

  destroy(): void {
    this.clear();
    this.hazardId = null;
  }
}

// ------------------------------------------------------------------ warning step

export async function hazardWarningEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'hazard_warning' }>,
  dur: number,
): Promise<void> {
  const v = hazardVisual(step.hazardId);
  ctx.shake(Math.min(dur, 600), 0.0025);
  void ctx.banner(`⚠ ${v.warnTitle}`, {
    size: 30,
    color: `#${v.color.toString(16).padStart(6, '0')}`,
    stroke: '#10061f',
    y: 112,
    holdMs: 420,
    transient: true,
  });
  await ctx.wait(dur);
}

// ------------------------------------------------------------------ trigger step

const FLOOR_Y = 380;

function dropRock(ctx: ArenaCtx, x: number, delay: number, tint: number): Promise<void> {
  const { scene, fx } = ctx;
  const rock = scene.add
    .image(x + 40, -30, TEX.shard)
    .setTint(tint)
    .setDepth(44)
    .setScale(1.1)
    .setAngle(25);
  return ctx
    .tw({
      targets: rock,
      x,
      y: FLOOR_Y + Phaser.Math.Between(-6, 18),
      angle: 200,
      delay,
      duration: 420,
      ease: 'Quad.easeIn',
    })
    .then(() => {
      fx.burst(x, FLOOR_Y, {
        tint: [0xff7a2f, 0xffd27a, 0x4a3a30],
        count: 7,
        speed: [40, 150],
        life: 520,
        scale: [0.9, 0],
        gravity: 260,
        angle: [-160, -20],
      });
      rock.destroy();
    });
}

function jaggedBolt(
  ctx: ArenaCtx,
  x: number,
  toY: number,
  color: number,
): Phaser.GameObjects.Graphics {
  const g = ctx.scene.add.graphics().setDepth(66);
  const pts: Array<{ x: number; y: number }> = [{ x: x + 18, y: -10 }];
  const steps = 7;
  for (let i = 1; i < steps; i += 1)
    pts.push({
      x: x + (i % 2 ? -1 : 1) * Phaser.Math.Between(10, 26) * (1 - i / steps),
      y: -10 + ((toY + 10) * i) / steps,
    });
  pts.push({ x, y: toY });
  for (const [w, a, c] of [
    [14, 0.35, color],
    [5, 1, 0xffffff],
  ] as const) {
    g.lineStyle(w, c, a);
    g.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) g.moveTo(p.x, p.y);
      else g.lineTo(p.x, p.y);
    });
    g.strokePath();
  }
  return g;
}

export async function hazardTriggerEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'hazard_trigger' }>,
  dur: number,
): Promise<void> {
  const v = hazardVisual(step.hazardId);
  const { fx, scene } = ctx;
  const colorCss = `#${v.color.toString(16).padStart(6, '0')}`;
  void ctx.banner(v.triggerTitle, {
    size: 52,
    color: colorCss,
    stroke: '#10061f',
    y: 130,
    holdMs: 520,
  });
  const body = (s: Side): { x: number; y: number } => ctx.body(s);
  const extras: Array<Promise<void>> = [];
  switch (v.trigger) {
    case 'eruption': {
      ctx.shake(dur * 0.7, 0.012);
      fx.flash(0xff6a1f, 0.35, 420);
      for (let i = 0; i < 11; i += 1) {
        const x = 120 + ((i * 59) % 560) + (i % 2) * 14;
        extras.push(dropRock(ctx, x, 80 + i * 70, 0x5a3322));
      }
      break;
    }
    case 'whiteout': {
      const white = scene.add
        .rectangle(400, 225, 1200, 700, 0xffffff, 0)
        .setDepth(68)
        .setScrollFactor(0);
      extras.push(
        ctx
          .tw({ targets: white, alpha: 0.8, duration: dur * 0.3, yoyo: true, hold: dur * 0.15 })
          .then(() => {
            white.destroy();
          }),
      );
      for (const s of ['left', 'right'] as const) {
        const b = body(s);
        fx.burst(b.x, b.y - 20, {
          tex: TEX.shard,
          tint: [0x9be7ff, 0xe8fbff],
          count: 14,
          speed: [60, 200],
          life: 700,
          scale: [0.8, 0.1],
          spin: true,
        });
      }
      ctx.shake(dur * 0.4, 0.004);
      break;
    }
    case 'spirit_swirl': {
      fx.flash(0x6b4aa8, 0.3, 500);
      for (const s of ['left', 'right'] as const) {
        const b = body(s);
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * Math.PI * 2;
          const ghost = scene.add
            .image(b.x + Math.cos(a) * 150, b.y + Math.sin(a) * 60, TEX.spark)
            .setTint(i % 2 ? 0xe6d4ff : 0x9a6bff)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(60)
            .setScale(0.7);
          extras.push(
            ctx
              .tw({
                targets: ghost,
                x: b.x,
                y: b.y,
                angle: 360,
                scale: 0.1,
                alpha: 0,
                duration: dur * 0.7,
                delay: i * 50,
                ease: 'Cubic.easeIn',
              })
              .then(() => {
                ghost.destroy();
              }),
          );
        }
        fx.ring(b.x, b.y, 0x9a6bff, 2.2, 700, { squash: 0.5 });
      }
      break;
    }
    case 'lightning': {
      const struck = step.hits[0]?.side ?? 'left';
      const b = body(struck);
      fx.flash(0xfff6a8, 0.7, 260, 69);
      ctx.shake(dur * 0.5, 0.015);
      const bolt = jaggedBolt(ctx, b.x, b.y + 30, v.color);
      extras.push(
        ctx.tw({ targets: bolt, alpha: 0, duration: 420, delay: 120 }).then(() => {
          bolt.destroy();
        }),
      );
      fx.burst(b.x, b.y + 30, {
        tex: TEX.spark,
        tint: [0xfff6a8, 0xffffff],
        count: 18,
        speed: [80, 260],
        life: 500,
        scale: [0.9, 0],
      });
      fx.ring(b.x, b.y + 40, 0xfff6a8, 2.6, 520, { squash: 0.4 });
      break;
    }
    case 'decree': {
      fx.flash(0xffc84a, 0.2, 500);
      for (const s of ['left', 'right'] as const) {
        const b = body(s);
        fx.burst(b.x, b.y - 90, {
          tex: TEX.spark,
          tint: [0xffd24a, 0xfff0b0],
          count: 14,
          speed: [30, 120],
          life: 900,
          scale: [0.7, 0],
          gravity: 60,
          angle: [60, 120],
        });
        fx.ring(b.x, b.y, 0xffd24a, 2.4, 650, { squash: 0.5 });
      }
      break;
    }
    case 'wave': {
      const wave = scene.add
        .rectangle(-120, FLOOR_Y - 40, 220, 170, 0x3fa7ff, 0.5)
        .setDepth(62)
        .setScrollFactor(0);
      extras.push(
        ctx.tw({ targets: wave, x: 920, duration: dur * 0.75, ease: 'Sine.easeInOut' }).then(() => {
          wave.destroy();
        }),
      );
      for (const s of ['left', 'right'] as const) {
        const b = body(s);
        fx.burst(b.x, FLOOR_Y, {
          tex: TEX.drop,
          tint: [0x9bd8ff, 0xffffff],
          count: 16,
          speed: [90, 240],
          life: 700,
          scale: [1, 0.2],
          gravity: 420,
          angle: [-150, -30],
          blend: 'NORMAL',
        });
      }
      ctx.shake(dur * 0.4, 0.005);
      break;
    }
  }
  // Numbers: what it did to each side.
  for (const h of step.hits) {
    const b = body(h.side);
    if (h.healthDamage > 0)
      fx.float(b.x, b.y - 100, `-${String(h.healthDamage)}`, { color: '#ff6a4d', size: 44 });
    else if (h.absorbed > 0) fx.float(b.x, b.y - 100, 'Blocked', { color: '#6cc8ff', size: 30 });
    if (h.shieldGained > 0)
      fx.float(b.x, b.y - 100, `+${String(h.shieldGained)} shield`, {
        color: '#ffd24a',
        size: 30,
      });
    if (h.status)
      fx.float(b.x, b.y - 140, STATUS_DISPLAY[h.status].name, { color: '#ffffff', size: 24 });
  }
  await Promise.all([ctx.wait(dur), ...extras]);
}

// ------------------------------------------------------------------ combo step

export async function comboEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'combo' }>,
  dur: number,
): Promise<void> {
  const c = comboVisual(step.combo, step.bonus);
  const b = ctx.body(step.target);
  const { fx } = ctx;
  fx.float(b.x, b.y - 130, c.text, { color: c.color, stroke: c.stroke, size: 46, depth: 66 });
  fx.glow(b.x, b.y, c.tint, 5, dur);
  switch (c.burst) {
    case 'explosion':
      fx.burst(b.x, b.y, {
        tint: [0xfff06a, c.tint, 0xff5a1f],
        count: 26,
        speed: [90, 300],
        life: 650,
        scale: [1.3, 0],
      });
      fx.ring(b.x, b.y, c.tint, 3.4, 520);
      ctx.shake(220, 0.012);
      break;
    case 'shards':
      fx.burst(b.x, b.y, {
        tex: TEX.shard,
        tint: [0xe8fbff, c.tint],
        count: 22,
        speed: [100, 320],
        life: 800,
        scale: [1, 0.1],
        gravity: 200,
        spin: true,
      });
      fx.ring(b.x, b.y, c.tint, 2.8, 460, { squash: 0.7 });
      ctx.shake(180, 0.01);
      break;
    case 'melt':
      fx.burst(b.x, b.y, {
        tint: [0xfff06a, c.tint, 0xff5a1f],
        count: 14,
        speed: [60, 190],
        life: 560,
        scale: [1, 0],
      });
      fx.burst(b.x, b.y - 10, {
        tex: TEX.drop,
        tint: [0x9be7ff, 0xe0f7ff],
        count: 12,
        speed: [30, 140],
        life: [700, 1000],
        scale: [0.7, 0.3],
        gravity: 380,
        angle: [-150, -30],
        blend: 'NORMAL',
      });
      fx.ring(b.x, ctx.groundY + 4, 0x9be7ff, 2.2, 520, { squash: 0.25, depth: 12 });
      ctx.shake(160, 0.008);
      break;
    case 'shock': {
      fx.burst(b.x, b.y, {
        tex: TEX.spark,
        tint: [0xffffff, c.tint, 0x7fd8ff],
        count: 22,
        speed: [120, 340],
        life: 420,
        scale: [0.9, 0],
      });
      fx.ring(b.x, b.y, c.tint, 3, 360);
      const g = ctx.scene.add.graphics().setDepth(66);
      for (let k = 0; k < 4; k += 1) {
        const a = (k / 4) * Math.PI * 2 + 0.4;
        let px = b.x;
        let py = b.y;
        g.lineStyle(3, k % 2 === 0 ? 0xffffff : c.tint, 1)
          .beginPath()
          .moveTo(px, py);
        for (let j = 1; j <= 4; j += 1) {
          px = b.x + Math.cos(a) * j * 22 + Math.sin(j * 9 + k * 3) * 8;
          py = b.y + Math.sin(a) * j * 22 + Math.cos(j * 7 + k) * 8;
          g.lineTo(px, py);
        }
        g.strokePath();
      }
      ctx.scene.tweens.add({
        targets: g,
        alpha: 0,
        duration: 320,
        onComplete: () => {
          g.destroy();
        },
      });
      ctx.shake(180, 0.01);
      break;
    }
    case 'steam':
      fx.burst(b.x, b.y + 20, {
        tint: [0xffffff, c.tint],
        count: 20,
        speed: [20, 90],
        life: [700, 1100],
        scale: [0.8, 2.4],
        alpha: [0.6, 0],
        gravity: -80,
        blend: 'NORMAL',
        angle: [-150, -30],
      });
      break;
  }
  await ctx.wait(dur);
}
