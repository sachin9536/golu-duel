/**
 * The six character ultimates (COMBAT_RULES §15.6). Each is a ~3s cinematic built on the same
 * framework as the Banka Yadav Attack: dim + vignette + camera focus + banner + charge, then an
 * ultimate-specific strike on the opponent. The numbers (damage, heal, shield) come from the hit /
 * heal / shield steps that follow; nothing here decides outcomes.
 */
import Phaser from 'phaser';
import { ACTION_DISPLAY } from '@golu/shared';
import type { CharacterUltimateId, Side } from './choreography';
import { TEX } from './fx';
import { Pen, type Pt } from './pen';
import { ELEMENT_COLORS, type ArenaCtx, type Point } from './spellFx';

const dirOf = (side: Side): 1 | -1 => (side === 'left' ? 1 : -1);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const rand = (a: number, b: number): number => Phaser.Math.FloatBetween(a, b);

interface UltStyle {
  color: number;
  core: number;
  banner: string;
  stroke: string;
}

export const ULTIMATE_STYLES: Readonly<Record<CharacterUltimateId, UltStyle>> = {
  inferno: { color: 0xff7a2f, core: 0xffe08a, banner: '#ffd9a0', stroke: '#6b1a00' },
  absolute_zero: { color: 0x9be7ff, core: 0xffffff, banner: '#e6faff', stroke: '#0c3a5a' },
  thunder_god: { color: 0xffe14d, core: 0xffffff, banner: '#fff7b0', stroke: '#2a2a6b' },
  deaths_embrace: { color: 0x8d5cff, core: 0x2a0f55, banner: '#e0d0ff', stroke: '#2a0f55' },
  titans_bulwark: { color: 0xb98b4e, core: 0xe9cf9f, banner: '#f6e2b8', stroke: '#4a2c0a' },
  shadow_feint: { color: 0x6a3aff, core: 0xd9c0ff, banner: '#d9c0ff', stroke: '#1a0a40' },
};

function destroyAll(list: Array<{ destroy: () => void }>): void {
  for (const o of list) o.destroy();
  list.length = 0;
}

/** Shared build-up: dim, vignette, focus, banner, growing orb and converging sparks. */
async function charge(
  ctx: ArenaCtx,
  side: Side,
  id: CharacterUltimateId,
  style: UltStyle,
  ms: number,
): Promise<Phaser.GameObjects.Image[]> {
  const { scene, fx } = ctx;
  const orb = ctx.orb(side);
  const body = ctx.body(side);
  ctx.liftCaster(side);
  ctx.dim(0.55, ms * 0.35);
  ctx.vignette(1, ms * 0.5);
  void ctx.focus({ x: lerp(body.x, 400, 0.15), y: body.y - 30 }, 1.3, ms * 0.5);
  ctx.pose(side, 'charge');
  void ctx.banner(ACTION_DISPLAY[id].name.toUpperCase(), {
    color: style.banner,
    stroke: style.stroke,
    size: 48,
    y: 92,
    holdMs: ms * 0.7,
  });
  const glow = scene.add
    .image(orb.x, orb.y, TEX.dot)
    .setTint(style.color)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(54)
    .setScale(0.5);
  const core = scene.add
    .image(orb.x, orb.y, TEX.dot)
    .setTint(style.core)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(55)
    .setScale(0.25);
  scene.tweens.add({
    targets: glow,
    scale: 3.8,
    duration: ms,
    ease: 'Quad.easeIn',
    onUpdate: () => {
      const o = ctx.orb(side);
      glow.setPosition(o.x, o.y);
      core.setPosition(o.x, o.y);
    },
  });
  scene.tweens.add({ targets: core, scale: 1.7, duration: ms, ease: 'Quad.easeIn' });
  const ticks = Math.floor((ms * 0.8) / 70);
  for (let i = 0; i < ticks; i += 1) {
    scene.time.delayedCall(i * 70, () => {
      if (fx.budget.reserve(1, 380, performance.now()) < 1) return;
      const a = rand(0, Math.PI * 2);
      const r = rand(90, 150);
      const spark = scene.add
        .image(orb.x + Math.cos(a) * r, orb.y + Math.sin(a) * r * 0.7, TEX.spark)
        .setTint(i % 2 ? style.core : style.color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(55)
        .setScale(0.5)
        .setAlpha(0);
      scene.tweens.add({
        targets: spark,
        x: orb.x,
        y: orb.y,
        alpha: 1,
        scale: 0.1,
        duration: 380,
        ease: 'Cubic.easeIn',
        onComplete: () => {
          spark.destroy();
        },
      });
    });
  }
  await ctx.wait(ms);
  fx.flash(style.color, 0.3, 160);
  return [glow, core];
}

async function finish(ctx: ArenaCtx): Promise<void> {
  ctx.dim(0, 260);
  ctx.vignette(0, 260);
  ctx.liftCaster(null);
  await ctx.resetCamera(240);
}

/** Runs one character ultimate. `dur` is the whole step (~3.2s). */
export async function playUltimate(
  ctx: ArenaCtx,
  side: Side,
  target: Side,
  id: CharacterUltimateId,
  dur: number,
): Promise<void> {
  const style = ULTIMATE_STYLES[id];
  const strikeMs = dur * 0.58;
  const orbs = await charge(ctx, side, id, style, dur * 0.3);
  ctx.pose(side, 'release');
  void ctx.tw({ targets: orbs, alpha: 0, duration: 160 }).then(() => {
    destroyAll(orbs);
  });
  const t = ctx.body(target);
  const c = ctx.body(side);
  if (id !== 'titans_bulwark' && id !== 'shadow_feint')
    await ctx.focus({ x: lerp(t.x, 400, 0.2), y: t.y - 20 }, 1.22, dur * 0.1);
  switch (id) {
    case 'inferno':
      await infernoStrike(ctx, t, strikeMs);
      break;
    case 'absolute_zero':
      await zeroStrike(ctx, t, strikeMs);
      break;
    case 'thunder_god':
      await thunderStrike(ctx, t, strikeMs);
      break;
    case 'deaths_embrace':
      await embraceStrike(ctx, side, t, strikeMs);
      break;
    case 'titans_bulwark':
      await bulwarkStrike(ctx, side, c, strikeMs);
      break;
    case 'shadow_feint':
      await feintStrike(ctx, side, c, t, strikeMs);
      break;
  }
  await finish(ctx);
}

// ------------------------------------------------------------------ Inferno: fire tornado

async function infernoStrike(ctx: ArenaCtx, t: Point, ms: number): Promise<void> {
  const { scene, fx } = ctx;
  const n = 26;
  const flames: Phaser.GameObjects.Image[] = [];
  const tints = [0xff4a10, 0xff7a2f, 0xffb04a, 0xffe08a];
  for (let i = 0; i < n; i += 1)
    flames.push(
      scene.add
        .image(t.x, ctx.groundY, TEX.dot)
        .setTint(tints[i % 4] ?? 0xff7a2f)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(56)
        .setAlpha(0),
    );
  fx.ring(t.x, ctx.groundY + 4, 0xff7a2f, 3, 700, { squash: 0.28, depth: 44 });
  fx.glow(t.x, ctx.groundY - 40, 0xff5a1f, 7, ms * 0.9, 44);
  ctx.shake(ms * 0.8, 0.006);
  const proxy = { k: 0 };
  await ctx.tw({
    targets: proxy,
    k: 1,
    duration: ms,
    ease: 'Sine.easeInOut',
    onUpdate: () => {
      const grow = Math.min(1, proxy.k * 3);
      const fade = proxy.k > 0.85 ? (1 - proxy.k) / 0.15 : 1;
      flames.forEach((f, i) => {
        const h = (i / n + proxy.k * 0.6) % 1;
        const r = (12 + h * 52) * grow;
        const a = proxy.k * 16 + i * 0.95 + h * 5;
        f.setPosition(t.x + Math.cos(a) * r, ctx.groundY - h * 210 * grow + Math.sin(a) * r * 0.25)
          .setScale(0.35 + h * 0.65)
          .setAlpha(0.9 * fade);
      });
    },
  });
  fx.burst(t.x, ctx.groundY - 90, {
    tint: [0xff7a2f, 0xffe08a],
    count: 28,
    speed: [80, 260],
    life: [500, 900],
    scale: [0.9, 0],
    gravity: 200,
  });
  destroyAll(flames);
}

// ------------------------------------------------------------------ Absolute Zero: ice prison

async function zeroStrike(ctx: ArenaCtx, t: Point, ms: number): Promise<void> {
  const { scene, fx } = ctx;
  const crystals: Phaser.GameObjects.Graphics[] = [];
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const h = 90 + (i % 3) * 26;
    const outline: Pt[] = [
      [-10, 0],
      [-7, -h * 0.8],
      [0, -h],
      [8, -h * 0.75],
      [11, 0],
    ];
    const g = scene.add.graphics();
    const p = new Pen(g);
    p.fill(0x8fdcff, 0.82).poly(outline);
    p.fill(0xeaffff, 0.75).poly([
      [-4, 0],
      [-5, -h * 0.7],
      [0, -h * 0.97],
      [1, 0],
    ]);
    p.line(2, 0xffffff, 0.9).stroke(outline);
    const front = Math.sin(a) > 0;
    g.setPosition(t.x + Math.cos(a) * 64, ctx.groundY + 2 + Math.sin(a) * 14)
      .setDepth(front ? 58 : 18)
      .setScale(1, 0.05)
      .setAngle(Math.cos(a) * -9);
    crystals.push(g);
  }
  fx.glow(t.x, t.y, 0x9be7ff, 6, ms * 0.5, 44);
  fx.ring(t.x, ctx.groundY + 4, 0xdfffff, 3, 600, { squash: 0.28, depth: 44 });
  const rise = ms * 0.35;
  crystals.forEach((g, i) => {
    scene.tweens.add({
      targets: g,
      scaleY: 1,
      duration: rise,
      delay: i * 45,
      ease: 'Back.easeOut',
      onStart: () => {
        fx.burst(g.x, ctx.groundY + 2, {
          tex: TEX.shard,
          tint: [0xdfffff, 0x9be7ff],
          count: 3,
          speed: [30, 120],
          life: 500,
          scale: [0.6, 0.2],
          gravity: 300,
          blend: 'NORMAL',
          angle: [-160, -20],
        });
      },
    });
  });
  ctx.shake(rise, 0.005);
  await ctx.wait(rise + count * 45);
  fx.flash(0xdff8ff, 0.4, 260);
  await ctx.wait(ms * 0.25);
  for (const g of crystals) {
    fx.burst(g.x, ctx.groundY - 50, {
      tex: TEX.shard,
      tint: [0xeaffff, 0x9be7ff, 0xffffff],
      count: 4,
      speed: [60, 240],
      life: [500, 900],
      scale: [1, 0.3],
      gravity: 700,
      spin: true,
      blend: 'NORMAL',
    });
    g.destroy();
  }
  ctx.shake(200, 0.008);
  await ctx.wait(ms * 0.1);
}

// ------------------------------------------------------------------ Thunder God: sky bolts

function boltPoints(x0: number, y0: number, x1: number, y1: number): Pt[] {
  const pts: Pt[] = [[x0, y0]];
  const steps = 8;
  for (let i = 1; i < steps; i += 1) {
    const k = i / steps;
    pts.push([lerp(x0, x1, k) + rand(-22, 22), lerp(y0, y1, k)]);
  }
  pts.push([x1, y1]);
  return pts;
}

async function thunderStrike(ctx: ArenaCtx, t: Point, ms: number): Promise<void> {
  const { scene, fx } = ctx;
  const cloud = scene.add
    .image(t.x, 8, TEX.dot)
    .setTint(0x1a1a3a)
    .setDepth(56)
    .setScale(12, 2.2)
    .setAlpha(0);
  void ctx.tw({ targets: cloud, alpha: 0.85, duration: ms * 0.15 });
  const bolts = 5;
  const gap = (ms * 0.7) / bolts;
  for (let k = 0; k < bolts; k += 1) {
    const last = k === bolts - 1;
    const tx = last ? t.x : t.x + (k % 2 ? 1 : -1) * (20 + k * 14);
    const g = scene.add.graphics().setDepth(60);
    const p = new Pen(g);
    const pts = boltPoints(tx + rand(-30, 30), 0, tx, ctx.groundY - 10);
    p.line(last ? 16 : 10, 0x7ab8ff, 0.5).stroke(pts);
    p.line(last ? 7 : 4, 0xffffff, 1).stroke(pts);
    fx.flash(0xdfe8ff, last ? 0.5 : 0.28, 130);
    fx.glow(tx, ctx.groundY - 10, 0xffe14d, last ? 7 : 4, 300, 61);
    fx.ring(tx, ctx.groundY, ELEMENT_COLORS.lightning.main, last ? 3 : 1.8, 360, { squash: 0.3 });
    fx.burst(tx, ctx.groundY - 10, {
      tex: TEX.spark,
      tint: [0xffe14d, 0xffffff],
      count: last ? 22 : 9,
      speed: [80, 300],
      life: 420,
      scale: [0.8, 0],
    });
    ctx.shake(last ? 340 : 140, last ? 0.014 : 0.006);
    void ctx.tw({ targets: g, alpha: 0, duration: 220, delay: 90 }).then(() => {
      g.destroy();
    });
    await ctx.wait(gap);
  }
  await ctx.tw({ targets: cloud, alpha: 0, duration: ms * 0.15 });
  cloud.destroy();
}

// ------------------------------------------------------------------ Death's Embrace

const HAND_PALM: readonly Pt[] = [
  [-14, 0],
  [-16, -22],
  [0, -30],
  [16, -22],
  [14, 0],
];
const HAND_FINGERS: ReadonlyArray<readonly [Pt, Pt]> = [
  [
    [-13, -22],
    [-20, -56],
  ],
  [
    [-5, -27],
    [-7, -66],
  ],
  [
    [4, -27],
    [8, -64],
  ],
  [
    [12, -22],
    [22, -54],
  ],
];

async function embraceStrike(ctx: ArenaCtx, side: Side, t: Point, ms: number): Promise<void> {
  const { scene, fx } = ctx;
  const hands: Phaser.GameObjects.Graphics[] = [];
  [-46, 0, 46].forEach((dx, i) => {
    const g = scene.add.graphics().setDepth(i === 1 ? 58 : 57);
    const p = new Pen(g);
    p.line(8, 0x8d5cff, 0.5);
    for (const [a, b] of HAND_FINGERS) p.seg(a, b);
    p.line(6, 0x1a0a33, 1);
    for (const [a, b] of HAND_FINGERS) p.seg(a, b);
    p.fill(0x1a0a33).poly(HAND_PALM);
    p.line(2, 0xb892ff, 0.8).stroke(HAND_PALM, false);
    g.setPosition(t.x + dx, ctx.groundY + 70).setAlpha(0);
    hands.push(g);
  });
  fx.glow(t.x, ctx.groundY, 0x8d5cff, 6, ms * 0.6, 44);
  fx.ring(t.x, ctx.groundY + 4, 0x8d5cff, 3, 700, { squash: 0.28, depth: 44 });
  await Promise.all(
    hands.map((g, i) =>
      ctx.tw({
        targets: g,
        y: ctx.groundY + 6,
        alpha: 1,
        angle: (i - 1) * -10,
        duration: ms * 0.3,
        delay: i * 80,
        ease: 'Back.easeOut',
      }),
    ),
  );
  await Promise.all(
    hands.map((g, i) =>
      ctx.tw({
        targets: g,
        angle: (i - 1) * 18,
        y: ctx.groundY - 24,
        scaleY: 0.78,
        duration: ms * 0.14,
        ease: 'Quad.easeIn',
      }),
    ),
  );
  fx.flash(0x2a0f55, 0.4, 200);
  ctx.shake(220, 0.007);
  // drain beam: target -> caster
  const from: Point = { x: t.x, y: t.y - 10 };
  const to = ctx.orb(side);
  const mid: Point = { x: lerp(from.x, to.x, 0.5), y: Math.min(from.y, to.y) - 70 };
  const sparks = 16;
  const beamMs = ms * 0.4;
  const imgs: Phaser.GameObjects.Image[] = [];
  for (let i = 0; i < sparks; i += 1)
    imgs.push(
      scene.add
        .image(from.x, from.y, i % 3 ? TEX.dot : TEX.spark)
        .setTint(i % 2 ? 0xb86aff : 0x7affb8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(59)
        .setScale(0.32)
        .setAlpha(0),
    );
  const proxy = { k: 0 };
  void ctx.tw({
    targets: proxy,
    k: 1,
    duration: beamMs,
    ease: 'Linear',
    onUpdate: () => {
      imgs.forEach((im, i) => {
        const u = Math.min(1, Math.max(0, proxy.k * 1.5 - (i / sparks) * 0.5));
        const x = (1 - u) * (1 - u) * from.x + 2 * (1 - u) * u * mid.x + u * u * to.x;
        const y = (1 - u) * (1 - u) * from.y + 2 * (1 - u) * u * mid.y + u * u * to.y;
        im.setPosition(x, y).setAlpha(u > 0 && u < 1 ? 0.95 : 0);
      });
    },
  });
  await ctx.wait(beamMs * 0.9);
  fx.glow(to.x, to.y, 0x7affb8, 4, 420, 58);
  fx.burst(to.x, to.y, {
    tex: TEX.spark,
    tint: [0x7affb8, 0xb86aff],
    count: 12,
    speed: [40, 140],
    life: 500,
    scale: [0.6, 0],
  });
  await ctx.wait(ms * 0.1);
  destroyAll(imgs);
  await Promise.all(
    hands.map((g) => ctx.tw({ targets: g, alpha: 0, y: g.y + 50, duration: ms * 0.14 })),
  );
  destroyAll(hands);
}

// ------------------------------------------------------------------ Titan's Bulwark: rock fortress

async function bulwarkStrike(ctx: ArenaCtx, side: Side, c: Point, ms: number): Promise<void> {
  const { scene, fx } = ctx;
  const dir = dirOf(side);
  const parts: Phaser.GameObjects.Graphics[] = [];
  const mk = (dx: number, w: number, h: number, depth: number, gold: boolean): void => {
    const g = scene.add.graphics().setDepth(depth);
    const p = new Pen(g);
    p.fill(0x6a5a4a).rect(-w / 2, -h, w, h);
    p.fill(0x8a7660).rect(-w / 2, -h, w * 0.4, h);
    p.fill(0x4a3c30)
      .rect(-w / 2 - 3, -h - 14, w / 3, 14)
      .rect(-w / 6, -h - 14, w / 3, 14)
      .rect(w / 2 - w / 3 + 3, -h - 14, w / 3, 14);
    p.fill(0x1b1410).rrect(-3, -h * 0.6, 6, 16, 2);
    if (gold) p.fill(0xffd24a).rect(-w / 2, -h * 0.35, w, 4);
    g.setPosition(c.x + dir * dx, ctx.groundY + 8).setScale(1, 0.04);
    parts.push(g);
  };
  mk(-70, 40, 100, 9, true);
  mk(-30, 54, 62, 19, false);
  mk(52, 40, 108, 59, true);
  mk(92, 54, 66, 59, false);
  mk(8, 30, 130, 19, true);
  const rise = ms * 0.3;
  parts.forEach((g, i) => {
    scene.tweens.add({
      targets: g,
      scaleY: 1,
      duration: rise,
      delay: i * 90,
      ease: 'Back.easeOut',
      onStart: () => {
        fx.burst(g.x, ctx.groundY + 4, {
          tint: 0xb98b4e,
          count: 6,
          speed: [30, 120],
          life: 600,
          scale: [0.8, 1.8],
          alpha: [0.6, 0],
          blend: 'NORMAL',
          angle: [-170, -10],
        });
        ctx.shake(120, 0.006);
      },
    });
  });
  await ctx.wait(rise + parts.length * 90);
  fx.glow(c.x, c.y, 0xffd24a, 6, 600, 58);
  fx.ring(c.x, c.y, 0xffd24a, 3.4, 600, { depth: 58 });
  fx.burst(c.x, c.y - 30, {
    tex: TEX.spark,
    tint: [0xffd24a, 0xfff3b0],
    count: 18,
    speed: [60, 200],
    life: 700,
    scale: [0.7, 0],
  });
  await ctx.wait(ms * 0.3);
  await Promise.all(parts.map((g) => ctx.tw({ targets: g, alpha: 0, duration: ms * 0.12 })));
  destroyAll(parts);
}

// ------------------------------------------------------------------ Shadow Feint: clones

async function feintStrike(
  ctx: ArenaCtx,
  side: Side,
  c: Point,
  t: Point,
  ms: number,
): Promise<void> {
  const { fx } = ctx;
  const dir = dirOf(side);
  const clones: Phaser.GameObjects.Container[] = [];
  const offsets = [-10, 0, 10];
  offsets.forEach((dy, i) => {
    const cl = ctx.clone(side, 0x1a0a40, 0.55);
    if (!cl) return;
    cl.setPosition(c.x, ctx.groundY + dy).setDepth(30 + i);
    clones.push(cl);
    fx.burst(c.x, c.y, {
      tint: [0x6a3aff, 0x1a0a40],
      count: 6,
      speed: [30, 100],
      life: 500,
      scale: [0.8, 0],
    });
  });
  const stopX = t.x - dir * 60;
  await Promise.all(
    clones.map((cl, i) =>
      ctx.tw({
        targets: cl,
        x: stopX,
        y: ctx.groundY + (offsets[i] ?? 0) - (i === 1 ? 26 : 0),
        duration: ms * 0.3,
        delay: i * 90,
        ease: 'Cubic.easeIn',
      }),
    ),
  );
  for (const cl of clones) {
    fx.burst(cl.x, cl.y - 60, {
      tint: [0x6a3aff, 0x1a0a40, 0xb8b0cc],
      count: 10,
      speed: [30, 110],
      life: 700,
      scale: [1, 2],
      alpha: [0.8, 0],
      blend: 'NORMAL',
    });
  }
  destroyAll(clones);
  // the real one strikes
  const real = ctx.casterBody(side);
  if (real) {
    await ctx.tw({
      targets: real,
      x: Math.abs(t.x - c.x) - 62,
      duration: ms * 0.16,
      ease: 'Expo.easeIn',
    });
    slash(ctx, t, dir);
    ctx.shake(260, 0.012);
    fx.flash(0xd9c0ff, 0.5, 220);
    await ctx.wait(ms * 0.12);
    await ctx.tw({ targets: real, x: 0, duration: ms * 0.16, ease: 'Quad.easeOut' });
  } else {
    slash(ctx, t, dir);
    await ctx.wait(ms * 0.3);
  }
}

function slash(ctx: ArenaCtx, t: Point, dir: 1 | -1): void {
  const { scene, fx } = ctx;
  for (let i = 0; i < 3; i += 1) {
    const g = scene.add.graphics().setDepth(62);
    const p = new Pen(g);
    p.line(7 - i * 2, i === 0 ? 0xffffff : 0xb892ff, 1).stroke([
      [-48, -40 + i * 22],
      [-12, -8 + i * 22],
      [30, 18 + i * 22],
      [52, 40 + i * 22],
    ]);
    g.setPosition(t.x, t.y - 30)
      .setScale(dir, 1)
      .setAlpha(1);
    scene.tweens.add({
      targets: g,
      alpha: 0,
      scaleX: dir * 1.25,
      duration: 360,
      delay: i * 60,
      onComplete: () => {
        g.destroy();
      },
    });
  }
  fx.burst(t.x, t.y, {
    tex: TEX.spark,
    tint: [0xd9c0ff, 0x6a3aff, 0xffffff],
    count: 20,
    speed: [100, 340],
    life: 500,
    scale: [0.8, 0],
  });
}
