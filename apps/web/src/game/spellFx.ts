/**
 * Spell visual effects: per-element projectiles and impacts, counter rune, heal and drain beam,
 * coin arcs, burn licks and the Banka Yadav Attack cinematic. Everything here is driven by values
 * the server already decided (the choreography plan); nothing computes rules.
 */
import Phaser from 'phaser';
import { ACTION_DISPLAY } from '@golu/shared';
import type { Side, VisualElement, VisualStep } from './choreography';
import { TEX, type Fx } from './fx';
import { Pen, type Pt } from './pen';

export const ELEMENT_COLORS: Readonly<Record<VisualElement, { main: number; core: number }>> = {
  fire: { main: 0xff7a2f, core: 0xffe08a },
  water: { main: 0x3fa7ff, core: 0xcdeaff },
  ice: { main: 0x9be7ff, core: 0xffffff },
  lightning: { main: 0xffe14d, core: 0xffffff },
  shadow: { main: 0x8d5cff, core: 0x2a0f55 },
  earth: { main: 0xb98b4e, core: 0xe9cf9f },
  coins: { main: 0xffcf3f, core: 0xfff3b0 },
  arcane: { main: 0xff2e63, core: 0xffd1e0 },
};

export interface Point {
  x: number;
  y: number;
}

export interface BannerStyle {
  color?: string;
  stroke?: string;
  size?: number;
  y?: number;
  holdMs?: number;
  /** Side-remark banner (DODGED!, combo...): dropped when another banner is already queued. */
  transient?: boolean;
}

/** What the effect helpers need from the scene (kept narrow so effects stay decoupled). */
export interface ArenaCtx {
  scene: Phaser.Scene;
  fx: Fx;
  runes: Map<Side, Phaser.GameObjects.Container>;
  tw: (config: Phaser.Types.Tweens.TweenBuilderConfig) => Promise<void>;
  wait: (ms: number) => Promise<void>;
  orb: (side: Side) => Point;
  body: (side: Side) => Point;
  baseX: (side: Side) => number;
  groundY: number;
  runePoint: (counterSide: Side, incoming: Side) => Point;
  shake: (ms: number, intensity: number) => void;
  slowMo: (scale: number, realMs: number) => void;
  focus: (p: Point, zoom: number, ms: number) => Promise<void>;
  resetCamera: (ms: number) => Promise<void>;
  dim: (alpha: number, ms: number) => void;
  vignette: (alpha: number, ms: number) => void;
  liftCaster: (side: Side | null) => void;
  banner: (text: string, style?: BannerStyle) => Promise<void>;
  pose: (side: Side, name: 'charge' | 'release') => void;
  /** A translucent copy of a side's wizard (caller destroys it). Null when the side is not built. */
  clone: (side: Side, tint: number, alpha: number) => Phaser.GameObjects.Container | null;
  /** The inner body container of a wizard (its local x is "toward the opponent" for both sides). */
  casterBody: (side: Side) => Phaser.GameObjects.Container | null;
}

const dirOf = (side: Side): 1 | -1 => (side === 'left' ? 1 : -1);

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function tracked<T extends Phaser.GameObjects.GameObject>(list: T[], obj: T): T {
  list.push(obj);
  return obj;
}

// ------------------------------------------------------------------ impacts

export function impact(ctx: ArenaCtx, element: VisualElement, at: Point, scale = 1): void {
  const { fx } = ctx;
  const { main, core } = ELEMENT_COLORS[element];
  fx.glow(at.x, at.y, main, 3.2 * scale, 380);
  switch (element) {
    case 'fire':
      fx.ring(at.x, at.y, main, 1.6 * scale, 420);
      fx.burst(at.x, at.y, {
        tint: [0xff7a2f, 0xffcf3f, 0xff3b1f],
        count: 20,
        speed: [60, 220],
        life: [300, 600],
        scale: [0.7, 0],
        gravity: -80,
      });
      fx.burst(at.x, at.y, {
        tint: 0x2a1a1a,
        count: 6,
        speed: [20, 70],
        life: 700,
        scale: [0.8, 1.6],
        alpha: [0.4, 0],
        blend: 'NORMAL',
        gravity: -40,
      });
      break;
    case 'water':
      fx.ring(at.x, at.y, main, 1.4 * scale, 400, { squash: 0.5 });
      fx.burst(at.x, at.y, {
        tex: TEX.drop,
        tint: [0x3fa7ff, 0xcdeaff],
        count: 16,
        speed: [100, 260],
        life: [450, 750],
        scale: [0.6, 0.2],
        gravity: 520,
        angle: [-160, -20],
        blend: 'NORMAL',
      });
      break;
    case 'ice':
      fx.ring(at.x, at.y, 0xffffff, 1.5 * scale, 380);
      fx.burst(at.x, at.y, {
        tex: TEX.shard,
        tint: [0x9be7ff, 0xffffff, 0xcdeaff],
        count: 14,
        speed: [90, 260],
        life: [400, 700],
        scale: [0.9, 0.3],
        gravity: 260,
        spin: true,
        blend: 'NORMAL',
      });
      fx.burst(at.x, at.y, {
        tex: TEX.spark,
        tint: 0xffffff,
        count: 8,
        speed: [30, 120],
        life: 600,
        scale: [0.5, 0],
      });
      break;
    case 'lightning':
      fx.ring(at.x, at.y, main, 1.3 * scale, 300);
      fx.burst(at.x, at.y, {
        tex: TEX.spark,
        tint: [0xffe14d, 0xffffff],
        count: 16,
        speed: [120, 340],
        life: [200, 420],
        scale: [0.7, 0],
      });
      break;
    case 'shadow':
      fx.ring(at.x, at.y, 0xc9a8ff, 1.5 * scale, 460);
      fx.burst(at.x, at.y, {
        tint: [0x8d5cff, 0x2a0f55],
        count: 16,
        speed: [40, 180],
        life: [400, 800],
        scale: [0.9, 0.2],
        blend: 'NORMAL',
      });
      fx.burst(at.x, at.y, {
        tint: 0xc9a8ff,
        count: 8,
        speed: [60, 200],
        life: 500,
        scale: [0.4, 0],
      });
      break;
    case 'earth':
      fx.ring(at.x, at.y, core, 1.3 * scale, 420, { squash: 0.6 });
      fx.burst(at.x, at.y, {
        tex: TEX.shard,
        tint: [0xb98b4e, 0x8a6030, 0xe9cf9f],
        count: 14,
        speed: [100, 300],
        life: [500, 900],
        scale: [0.8, 0.3],
        gravity: 700,
        spin: true,
        blend: 'NORMAL',
      });
      fx.burst(at.x, at.y, {
        tint: 0xb98b4e,
        count: 6,
        speed: [20, 80],
        life: 700,
        scale: [0.9, 1.8],
        alpha: [0.4, 0],
        blend: 'NORMAL',
      });
      break;
    case 'coins':
      fx.burst(at.x, at.y, {
        tex: TEX.coin,
        tint: 0xffffff,
        count: 10,
        speed: [100, 260],
        life: [600, 900],
        scale: [0.9, 0.7],
        gravity: 600,
        alpha: [1, 0],
        blend: 'NORMAL',
      });
      fx.burst(at.x, at.y, {
        tex: TEX.spark,
        tint: 0xfff3b0,
        count: 10,
        speed: [40, 160],
        life: 500,
        scale: [0.6, 0],
      });
      break;
    case 'arcane':
      fx.ring(at.x, at.y, main, 1.5 * scale, 420);
      fx.burst(at.x, at.y, {
        tint: [0xff2e63, 0xffd1e0],
        count: 18,
        speed: [80, 260],
        life: [300, 600],
        scale: [0.7, 0],
      });
      break;
  }
}

// ------------------------------------------------------------------ projectiles

function projectileBody(
  scene: Phaser.Scene,
  element: VisualElement,
  dir: 1 | -1,
): Phaser.GameObjects.Container {
  const { main, core } = ELEMENT_COLORS[element];
  const parts: Phaser.GameObjects.GameObject[] = [];
  const glow = (tint: number, scale: number, alpha = 0.9, add = true): Phaser.GameObjects.Image =>
    scene.add
      .image(0, 0, TEX.dot)
      .setTint(tint)
      .setScale(scale)
      .setAlpha(alpha)
      .setBlendMode(add ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
  const g = scene.add.graphics();
  const p = new Pen(g);
  switch (element) {
    case 'fire':
      parts.push(glow(main, 1.9, 0.7), glow(0xffcf3f, 1.1), glow(0xffffff, 0.5));
      break;
    case 'water':
      p.line(10, main, 1).arcStroke(-6, 0, 22, -1.2, 1.2);
      p.line(5, core, 1).arcStroke(-6, 0, 22, -1.0, 1.0);
      parts.push(glow(main, 1.3, 0.4), g);
      break;
    case 'ice':
      p.fill(main).poly([
        [-34, 0],
        [-4, -10],
        [30, 0],
        [-4, 10],
      ]);
      p.fill(0xffffff).poly([
        [-14, 0],
        [-2, -4],
        [22, 0],
        [-2, 4],
      ]);
      parts.push(glow(main, 1.4, 0.5), g);
      break;
    case 'shadow':
      parts.push(
        glow(0x8d5cff, 2.1, 0.55),
        glow(0x2a0f55, 1.2, 1, false),
        glow(0x120626, 0.7, 1, false),
      );
      break;
    case 'earth':
      p.fill(0x8a6030).poly([
        [-16, 8],
        [-12, -10],
        [4, -18],
        [18, -6],
        [14, 12],
      ]);
      p.fill(core, 0.8).poly([
        [-8, -6],
        [4, -14],
        [10, -4],
        [-2, 0],
      ]);
      parts.push(g);
      break;
    case 'coins':
      parts.push(glow(main, 1.2, 0.5));
      for (const x of [-26, -13, 0]) parts.push(scene.add.image(x, 0, TEX.coin).setScale(0.9));
      break;
    case 'lightning':
    case 'arcane':
      parts.push(glow(main, 1.8, 0.6), glow(core, 0.9));
      break;
  }
  const c = scene.add.container(0, 0, parts);
  if (element === 'water' || element === 'ice') c.setScale(dir, 1);
  return c.setDepth(35);
}

function trailFor(
  ctx: ArenaCtx,
  element: VisualElement,
  obj: Phaser.GameObjects.Container,
  durationMs: number,
): () => void {
  const { fx } = ctx;
  switch (element) {
    case 'fire':
      return fx.trail(
        obj,
        {
          tint: [0xff7a2f, 0xffcf3f, 0xff3b1f],
          every: 24,
          life: 360,
          scale: [0.9, 0],
          speed: [10, 40],
          gravity: -50,
        },
        durationMs,
      );
    case 'water':
      return fx.trail(
        obj,
        {
          tex: TEX.drop,
          tint: [0x3fa7ff, 0xcdeaff],
          every: 28,
          life: 450,
          scale: [0.5, 0.15],
          speed: [20, 60],
          gravity: 300,
          blend: 'NORMAL',
        },
        durationMs,
      );
    case 'ice':
      return fx.trail(
        obj,
        {
          tex: TEX.spark,
          tint: [0xffffff, 0x9be7ff],
          every: 26,
          life: 420,
          scale: [0.5, 0],
          speed: [10, 50],
        },
        durationMs,
      );
    case 'shadow':
      return fx.trail(
        obj,
        {
          tint: [0x8d5cff, 0x2a0f55],
          every: 22,
          life: 520,
          scale: [0.9, 0.1],
          speed: [20, 70],
          blend: 'NORMAL',
          alpha: [0.8, 0],
        },
        durationMs,
      );
    case 'earth':
      return fx.trail(
        obj,
        {
          tint: 0xb98b4e,
          every: 34,
          life: 420,
          scale: [0.5, 1.2],
          alpha: [0.5, 0],
          blend: 'NORMAL',
        },
        durationMs,
      );
    case 'coins':
      return fx.trail(
        obj,
        { tex: TEX.spark, tint: [0xfff3b0, 0xffcf3f], every: 24, life: 420, scale: [0.5, 0] },
        durationMs,
      );
    default:
      return fx.trail(
        obj,
        { tint: [0xff2e63, 0xffd1e0], every: 24, life: 360, scale: [0.7, 0] },
        durationMs,
      );
  }
}

function bolt(g: Phaser.GameObjects.Graphics, from: Point, to: Point, jitter: number): void {
  const pts: Pt[] = [[from.x, from.y]];
  const n = 7;
  for (let i = 1; i < n; i += 1) {
    const t = i / n;
    pts.push([lerp(from.x, to.x, t) + Phaser.Math.Between(-jitter, jitter), lerp(from.y, to.y, t)]);
  }
  pts.push([to.x, to.y]);
  const p = new Pen(g);
  g.clear();
  p.line(14, 0xffe14d, 0.35).stroke(pts);
  p.line(7, 0xffe14d, 0.9).stroke(pts);
  p.line(3, 0xffffff, 1).stroke(pts);
  const mid = pts[3];
  if (mid) {
    const branch: Pt[] = [
      mid,
      [mid[0] + Phaser.Math.Between(-60, 60), mid[1] + 50],
      [mid[0] + Phaser.Math.Between(-90, 90), mid[1] + 90],
    ];
    p.line(4, 0xffe14d, 0.8).stroke(branch);
    p.line(1.5, 0xffffff, 1).stroke(branch);
  }
}

async function lightningStrike(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'projectile' }>,
  from: Point,
  target: Point,
  dur: number,
): Promise<void> {
  const { scene, fx } = ctx;
  fx.glow(from.x, from.y, 0xffe14d, 2.4, 260);
  fx.flash(0xcfd8ff, 0.5, 260);
  const top: Point = { x: target.x + Phaser.Math.Between(-30, 30), y: -30 };
  const g = scene.add.graphics().setDepth(45);
  const frames = 3;
  for (let i = 0; i < frames; i += 1) {
    bolt(g, top, target, 22 - i * 5);
    g.setAlpha(1);
    await ctx.wait(Math.max(30, dur / 6));
  }
  if (step.outcome === 'hit') impact(ctx, 'lightning', target);
  else if (step.outcome === 'countered') impact(ctx, 'lightning', target, 0.8);
  else
    fx.burst(target.x, target.y + 30, {
      tex: TEX.spark,
      tint: [0xffe14d, 0xffffff],
      count: 8,
      speed: [60, 180],
      life: 300,
      scale: [0.5, 0],
    });
  await ctx.tw({ targets: g, alpha: 0, duration: Math.max(60, dur / 4) });
  g.destroy();
}

async function bankaBeam(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'projectile' }>,
  from: Point,
  target: Point,
  dur: number,
): Promise<void> {
  const { scene, fx } = ctx;
  void ctx.resetCamera(dur * 0.7);
  const g = scene.add.graphics().setDepth(56).setBlendMode(Phaser.BlendModes.ADD);
  const head = scene.add
    .image(from.x, from.y, TEX.dot)
    .setTint(0xffd1e0)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(57)
    .setScale(3);
  const prog = { t: 0, w: 1 };
  const draw = (): void => {
    const hx = lerp(from.x, target.x, prog.t);
    const hy = lerp(from.y, target.y, prog.t);
    g.clear();
    const p = new Pen(g);
    const wob = Math.sin(scene.time.now / 20) * 4;
    p.line((84 + wob) * prog.w, 0xff2e63, 0.35).seg([from.x, from.y], [hx, hy]);
    p.line((52 + wob) * prog.w, 0xff6f9a, 0.65).seg([from.x, from.y], [hx, hy]);
    p.line(24 * prog.w, 0xffffff, 1).seg([from.x, from.y], [hx, hy]);
    head.setPosition(hx, hy).setScale(3.4 * prog.w);
  };
  const stop = fx.trail(
    head,
    {
      tint: [0xff2e63, 0xffd1e0, 0xffffff],
      every: 18,
      life: 420,
      scale: [1.1, 0],
      speed: [20, 90],
      quantity: 2,
    },
    dur * 1.2,
  );
  await ctx.tw({ targets: prog, t: 1, duration: dur * 1.2, ease: 'Cubic.easeIn', onUpdate: draw });
  stop();
  if (step.outcome === 'hit') {
    // the hit step owns the flash, shake and slow-mo; the beam keeps burning for a beat
    await ctx.wait(Math.min(180, dur * 0.3));
  }
  await ctx.tw({ targets: prog, w: 0, duration: 260, onUpdate: draw });
  g.destroy();
  head.destroy();
}

export async function flyProjectile(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'projectile' }>,
  dur: number,
): Promise<void> {
  const from = ctx.orb(step.from);
  const to = ctx.body(step.to);
  const dir = dirOf(step.from);
  let target: Point = { x: to.x - dir * 36, y: to.y };
  if (step.outcome === 'countered') target = ctx.runePoint(step.to, step.from);
  else if (step.outcome === 'dodged') target = { x: to.x + dir * 230, y: to.y - 10 };
  if (step.big) return bankaBeam(ctx, step, from, target, dur);
  if (step.element === 'lightning') return lightningStrike(ctx, step, from, target, dur);

  const { scene } = ctx;
  if (step.outcome === 'countered') openRune(ctx, step.to, step.from);
  const obj = projectileBody(scene, step.element, dir);
  obj.setPosition(from.x, from.y);
  const stop = trailFor(ctx, step.element, obj, dur);
  const arc = step.element === 'earth' ? 70 : 0;
  const prog = { t: 0 };
  await ctx.tw({
    targets: prog,
    t: 1,
    duration: dur,
    ease: step.outcome === 'dodged' ? 'Linear' : 'Quad.easeIn',
    onUpdate: () => {
      obj.x = lerp(from.x, target.x, prog.t);
      obj.y = lerp(from.y, target.y, prog.t) - arc * Math.sin(Math.PI * prog.t);
      if (step.element === 'earth' || step.element === 'coins') obj.angle += 14;
      if (step.element === 'shadow') obj.setScale(1 + Math.sin(prog.t * 24) * 0.08);
    },
  });
  stop();
  if (step.outcome === 'dodged') {
    await ctx.tw({ targets: obj, alpha: 0, duration: 140 });
  } else {
    impact(ctx, step.element, target, step.outcome === 'countered' ? 0.8 : 1);
    if (step.outcome === 'countered') {
      const rune = ctx.runes.get(step.to);
      if (rune) ctx.fx.glow(rune.x, rune.y, 0xffffff, 3, 260, 46);
    }
  }
  obj.destroy();
}

// ------------------------------------------------------------------ counter rune

export function openRune(ctx: ArenaCtx, side: Side, incoming: Side): Phaser.GameObjects.Container {
  const existing = ctx.runes.get(side);
  if (existing) return existing;
  const at = ctx.runePoint(side, incoming);
  const g = ctx.scene.add.graphics();
  const p = new Pen(g);
  p.line(5, 0xff6fb5, 1).ring(0, 0, 54).line(3, 0xffe1f0, 1).ring(0, 0, 42);
  p.line(3, 0xff6fb5, 1);
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    p.seg([Math.cos(a) * 46, Math.sin(a) * 46], [Math.cos(a) * 54, Math.sin(a) * 54]);
  }
  const tri = (rot: number): Pt[] =>
    [0, 1, 2].map((k): Pt => [
      Math.cos(rot + (k * Math.PI * 2) / 3) * 38,
      Math.sin(rot + (k * Math.PI * 2) / 3) * 38,
    ]);
  p.line(3, 0xffe1f0, 1)
    .stroke(tri(-Math.PI / 2), true)
    .stroke(tri(Math.PI / 2), true);
  const glow = ctx.scene.add
    .image(0, 0, TEX.dot)
    .setTint(0xff6fb5)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setScale(2.2)
    .setAlpha(0.7);
  const c = ctx.scene.add.container(at.x, at.y, [glow, g]).setDepth(32).setScale(0.1).setAlpha(0);
  ctx.runes.set(side, c);
  ctx.scene.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 220, ease: 'Back.easeOut' });
  ctx.scene.tweens.add({ targets: g, angle: 360, duration: 3000, repeat: -1 });
  return c;
}

export async function shatterRune(
  ctx: ArenaCtx,
  side: Side,
  other: Side,
  dur: number,
): Promise<void> {
  const rune = openRune(ctx, side, other);
  ctx.runes.delete(side);
  ctx.fx.flash(0xffe1f0, 0.25, 220, 40);
  ctx.fx.ring(rune.x, rune.y, 0xff6fb5, 2.2, 420);
  ctx.fx.burst(rune.x, rune.y, {
    tex: TEX.shard,
    tint: [0xff6fb5, 0xffe1f0],
    count: 18,
    speed: [120, 320],
    life: [400, 800],
    scale: [0.9, 0.2],
    spin: true,
    gravity: 200,
  });
  ctx.shake(200, 0.006);
  await ctx.tw({
    targets: rune,
    scale: 1.5,
    alpha: 0,
    duration: Math.min(260, dur * 0.4),
    ease: 'Cubic.easeOut',
  });
  rune.destroy();
}

// ------------------------------------------------------------------ misc spell effects

export async function healEffect(
  ctx: ArenaCtx,
  side: Side,
  drainFrom: Side | null,
  dur: number,
): Promise<void> {
  const p = ctx.body(side);
  const { fx, scene } = ctx;
  if (drainFrom) {
    const src = ctx.body(drainFrom);
    const g = scene.add.graphics().setDepth(44).setBlendMode(Phaser.BlendModes.ADD);
    const prog = { t: 0, a: 1 };
    const pen = new Pen(g);
    const draw = (): void => {
      g.clear();
      const pts: Pt[] = [];
      for (let i = 0; i <= 16; i += 1) {
        const t = i / 16;
        const wob = Math.sin(t * 12 - scene.time.now / 60) * 14 * Math.sin(Math.PI * t);
        pts.push([lerp(src.x, p.x, t), lerp(src.y, p.y, t) + wob]);
      }
      pen.line(16, 0x8d5cff, 0.4 * prog.a).stroke(pts);
      pen.line(6, 0xc9a8ff, 0.9 * prog.a).stroke(pts);
      pen.line(2, 0xffffff, prog.a).stroke(pts);
    };
    fx.burst(src.x, src.y, {
      tint: [0x8d5cff, 0x2a0f55],
      count: 10,
      speed: [20, 90],
      life: 500,
      scale: [0.7, 0],
      blend: 'NORMAL',
    });
    const orbs = scene.add
      .image(src.x, src.y, TEX.dot)
      .setTint(0xc9a8ff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(45)
      .setScale(0.9);
    const stop = fx.trail(
      orbs,
      { tint: [0xc9a8ff, 0x8d5cff], every: 30, life: 360, scale: [0.6, 0] },
      dur * 0.7,
    );
    void ctx
      .tw({ targets: orbs, x: p.x, y: p.y, duration: dur * 0.7, ease: 'Sine.easeIn' })
      .then(() => {
        stop();
        orbs.destroy();
      });
    await ctx.tw({ targets: prog, t: 1, duration: dur * 0.5, onUpdate: draw });
    await ctx.tw({ targets: prog, a: 0, duration: dur * 0.35, onUpdate: draw });
    g.destroy();
  }
  fx.glow(p.x, p.y + 20, 0x7dffa8, 3.2, 520);
  fx.burst(p.x, p.y + 50, {
    tex: TEX.spark,
    tint: [0x7dffa8, 0xe8ffd0, 0xffffff],
    count: 18,
    speed: [10, 60],
    life: [700, 1100],
    scale: [0.55, 0],
    gravity: -90,
    angle: [-120, -60],
  });
  fx.ring(p.x, p.y + 60, 0x7dffa8, 1.1, 520, { squash: 0.35 });
  if (!drainFrom) await ctx.wait(dur);
}

export async function coinsEffect(ctx: ArenaCtx, from: Side, to: Side, dur: number): Promise<void> {
  const a = ctx.body(from);
  const b = ctx.body(to);
  const jobs: Array<Promise<void>> = [];
  const coins: Phaser.GameObjects.Image[] = [];
  const stagger = dur * 0.07;
  for (let i = 0; i < 6; i += 1) {
    const coin = tracked(
      coins,
      ctx.scene.add
        .image(a.x, a.y - 30, TEX.coin)
        .setDepth(36)
        .setScale(0.9),
    );
    const prog = { t: 0 };
    const stop = ctx.fx.trail(
      coin,
      { tex: TEX.spark, tint: 0xfff3b0, every: 40, life: 300, scale: [0.4, 0] },
      dur,
    );
    jobs.push(
      ctx
        .tw({
          targets: prog,
          t: 1,
          duration: dur * 0.62,
          delay: i * stagger,
          ease: 'Sine.easeInOut',
          onUpdate: () => {
            coin.x = lerp(a.x, b.x, prog.t);
            coin.y = lerp(a.y - 30, b.y - 40, prog.t) - 90 * Math.sin(Math.PI * prog.t);
            coin.scaleX = 0.9 * Math.cos(prog.t * 18);
          },
        })
        .then(() => {
          stop();
          ctx.fx.burst(coin.x, coin.y, {
            tex: TEX.spark,
            tint: 0xfff3b0,
            count: 3,
            speed: [30, 90],
            life: 300,
            scale: [0.4, 0],
          });
          coin.destroy();
        }),
    );
  }
  await Promise.all(jobs);
  ctx.fx.glow(b.x, b.y - 40, 0xffcf3f, 2.4, 360);
}

export async function burnEffect(ctx: ArenaCtx, side: Side, dur: number): Promise<void> {
  const p = ctx.body(side);
  ctx.fx.burst(p.x, p.y + 30, {
    tint: [0xff7a2f, 0xffcf3f, 0xff3b1f],
    count: 22,
    speed: [20, 90],
    life: [450, 800],
    scale: [0.8, 0],
    gravity: -140,
    angle: [-130, -50],
  });
  ctx.fx.glow(p.x, p.y + 10, 0xff7a2f, 3, 420);
  await ctx.wait(dur);
}

// ------------------------------------------------------------------ Banka Yadav Attack

export async function bankaCharge(ctx: ArenaCtx, side: Side, dur: number): Promise<void> {
  const { scene, fx } = ctx;
  const orb = ctx.orb(side);
  const body = ctx.body(side);
  ctx.liftCaster(side);
  ctx.dim(0.62, dur * 0.25);
  ctx.vignette(1, dur * 0.4);
  void ctx.focus({ x: lerp(body.x, 400, 0.15), y: body.y - 30 }, 1.38, dur * 0.4);
  ctx.pose(side, 'charge');
  const phrase = ACTION_DISPLAY.banka_yadav.phrase ?? ACTION_DISPLAY.banka_yadav.name;
  void ctx.banner(phrase.toUpperCase(), {
    color: '#ffd1e0',
    stroke: '#6b0f2e',
    size: 54,
    y: 92,
    holdMs: dur * 0.55,
  });
  const glow = scene.add
    .image(orb.x, orb.y, TEX.dot)
    .setTint(0xff2e63)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(54)
    .setScale(0.6);
  const core = scene.add
    .image(orb.x, orb.y, TEX.dot)
    .setTint(0xffffff)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(55)
    .setScale(0.3);
  scene.tweens.add({
    targets: glow,
    scale: 5.2,
    duration: dur * 0.85,
    ease: 'Quad.easeIn',
    onUpdate: () => {
      const o = ctx.orb(side);
      glow.setPosition(o.x, o.y);
      core.setPosition(o.x, o.y);
    },
  });
  scene.tweens.add({ targets: core, scale: 2.2, duration: dur * 0.85, ease: 'Quad.easeIn' });
  // converging charge particles
  const ticks = Math.floor((dur * 0.75) / 45);
  for (let i = 0; i < ticks; i += 1) {
    scene.time.delayedCall(i * 45 + dur * 0.12, () => {
      for (let k = 0; k < 2; k += 1) {
        if (fx.budget.reserve(1, 420, performance.now()) < 1) continue;
        const a = Phaser.Math.FloatBetween(0, Math.PI * 2);
        const r = Phaser.Math.Between(120, 190);
        const spark = scene.add
          .image(orb.x + Math.cos(a) * r, orb.y + Math.sin(a) * r * 0.7, TEX.spark)
          .setTint(k ? 0xffd1e0 : 0xff2e63)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(55)
          .setScale(0.6)
          .setAlpha(0);
        scene.tweens.add({
          targets: spark,
          x: orb.x,
          y: orb.y,
          alpha: 1,
          scale: 0.1,
          angle: 180,
          duration: 420,
          ease: 'Cubic.easeIn',
          onComplete: () => {
            spark.destroy();
          },
        });
      }
    });
  }
  scene.time.delayedCall(dur * 0.55, () => {
    fx.ring(orb.x, orb.y, 0xff2e63, 3.2, 520, { fromScale: 2.6, depth: 54 });
    fx.ring(orb.x, orb.y, 0xffd1e0, 2.4, 420, { fromScale: 1.8, depth: 54 });
  });
  scene.time.delayedCall(dur * 0.7, () => {
    ctx.shake(dur * 0.3, 0.004);
  });
  await ctx.wait(dur);
  fx.flash(0xffffff, 0.45, 200);
  ctx.pose(side, 'release');
  void ctx.tw({ targets: [glow, core], alpha: 0, duration: 200 }).then(() => {
    glow.destroy();
    core.destroy();
  });
}

export async function bankaImpact(ctx: ArenaCtx, side: Side, hurt: boolean): Promise<void> {
  const p = ctx.body(side);
  const { fx } = ctx;
  fx.flash(0xffffff, 1, 700, 90);
  ctx.shake(650, 0.028);
  ctx.slowMo(0.25, 380);
  fx.ring(p.x, p.y, 0xffffff, 6, 700, { depth: 58 });
  fx.ring(p.x, p.y, 0xff2e63, 8, 900, { depth: 58, fromScale: 0.4 });
  fx.ring(p.x, p.y + 60, 0xffd1e0, 7, 800, { depth: 58, squash: 0.3 });
  fx.glow(p.x, p.y, 0xffffff, 9, 700, 58);
  if (hurt) {
    fx.burst(p.x, p.y, {
      tint: [0xff2e63, 0xffd1e0, 0xffffff],
      count: 36,
      speed: [140, 460],
      life: [400, 900],
      scale: [1.1, 0],
    });
    fx.burst(p.x, p.y + 20, {
      tex: TEX.shard,
      tint: [0xb98b4e, 0x8a6030, 0xff2e63],
      count: 30,
      speed: [160, 520],
      life: [700, 1300],
      scale: [1.1, 0.3],
      gravity: 900,
      spin: true,
      blend: 'NORMAL',
      angle: [-170, -10],
    });
  }
  await ctx.wait(0);
}
