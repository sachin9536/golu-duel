/**
 * Visuals for the rules 2.0.0 events: prediction reads, decoys, fake ultimates, reflection, passive
 * pops and round-event sparkles. Driven only by choreography steps; no rules in here.
 */
import Phaser from 'phaser';
import { ACTION_DISPLAY, PASSIVE_DISPLAY } from '@golu/shared';
import { passiveIconKind, passiveLabel, type Side, type VisualStep } from './choreography';
import { buildSpellCard } from './cardArt';
import { TEX } from './fx';
import { Pen, type Pt } from './pen';
import { ELEMENT_COLORS, type ArenaCtx } from './spellFx';

const dirOf = (side: Side): 1 | -1 => (side === 'left' ? 1 : -1);

function lensPoints(w: number, h: number): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= 12; i += 1) {
    const x = -w + (2 * w * i) / 12;
    pts.push([x, -h * Math.sin((Math.PI * i) / 12)]);
  }
  for (let i = 12; i >= 0; i -= 1) {
    const x = -w + (2 * w * i) / 12;
    pts.push([x, h * Math.sin((Math.PI * i) / 12)]);
  }
  return pts;
}

/** Eye icon over the predictor, then "READ!" / "MISREAD". */
export async function predictionEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'prediction' }>,
  dur: number,
): Promise<void> {
  const { scene, fx } = ctx;
  const b = ctx.body(step.side);
  const good = step.correct;
  const color = good ? 0xffd24a : 0x9aa4c8;
  const g = scene.add.graphics().setDepth(62);
  const p = new Pen(g);
  p.fill(0x0b0620, 0.8).poly(lensPoints(26, 14));
  p.fill(0xffffff).poly(lensPoints(22, 11));
  p.fill(color).circle(0, 0, 8);
  p.fill(0x1b1035).circle(0, 0, 3.6);
  p.fill(0xffffff).circle(-2, -2, 1.5);
  p.line(3, color, 1).stroke(lensPoints(26, 14), true);
  g.setPosition(b.x, b.y - 132).setScale(0);
  await ctx.tw({ targets: g, scale: 1.15, duration: dur * 0.25, ease: 'Back.easeOut' });
  fx.float(b.x, b.y - 168, good ? 'READ!' : 'MISREAD', {
    color: good ? '#ffd24a' : '#aab6e8',
    size: 40,
  });
  if (good) {
    fx.burst(b.x, b.y - 132, {
      tex: TEX.spark,
      tint: [0xffd24a, 0xffffff],
      count: 12,
      speed: [60, 170],
      life: 500,
      scale: [0.6, 0],
    });
    ctx.shake(120, 0.003);
  }
  await ctx.wait(dur * 0.4);
  await ctx.tw({ targets: g, alpha: 0, y: g.y - 12, duration: dur * 0.3 });
  g.destroy();
}

/** A decoy card pops up and disappears in a puff of smoke. */
export async function decoyEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'decoy' }>,
  dur: number,
): Promise<void> {
  const { scene, fx } = ctx;
  const b = ctx.body(step.side);
  const x = b.x + dirOf(step.side) * 78;
  const y = b.y - 30;
  const card = buildSpellCard(scene, 'decoy_spell');
  card.back.setVisible(false);
  card.front.setVisible(true);
  card.container.setPosition(x, y).setDepth(64).setScale(0);
  await ctx.tw({ targets: card.container, scale: 0.62, duration: dur * 0.3, ease: 'Back.easeOut' });
  await ctx.wait(dur * 0.15);
  for (let i = 0; i < 3; i += 1)
    fx.burst(x + (i - 1) * 14, y, {
      tint: [0xcfc8e0, 0x9a92b8],
      count: 8,
      speed: [20, 90],
      life: 700,
      scale: [1, 2.4],
      alpha: [0.8, 0],
      blend: 'NORMAL',
      depth: 65,
    });
  card.container.destroy();
  fx.float(x, y - 40, ACTION_DISPLAY.decoy_spell.name.toUpperCase(), {
    color: '#d9c8ff',
    size: 30,
  });
  const f = ctx.body(step.foiled);
  fx.float(f.x, f.y - 110, '?', { color: '#ffffff', size: 54 });
  await ctx.wait(dur * 0.45);
}

/** A fake ultimate charges up, fizzles and turns into confetti. */
export async function fakeUltimateEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'fake_ultimate' }>,
  dur: number,
): Promise<void> {
  const { scene, fx } = ctx;
  const orb = ctx.orb(step.side);
  const glow = scene.add
    .image(orb.x, orb.y, TEX.dot)
    .setTint(0xff2e63)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(55)
    .setScale(0.4);
  scene.tweens.add({
    targets: glow,
    scale: 3.4,
    duration: dur * 0.5,
    ease: 'Quad.easeIn',
    onUpdate: () => {
      const o = ctx.orb(step.side);
      glow.setPosition(o.x, o.y);
    },
  });
  await ctx.wait(dur * 0.5);
  // fizzle: wobble, shrink, puff of smoke
  await ctx.tw({
    targets: glow,
    scale: 0.2,
    alpha: 0.3,
    duration: dur * 0.18,
    ease: 'Bounce.easeOut',
  });
  glow.destroy();
  fx.burst(orb.x, orb.y, {
    tint: [0xb8b0cc, 0x8a82a0],
    count: 8,
    speed: [10, 60],
    life: 700,
    scale: [0.8, 2],
    alpha: [0.7, 0],
    blend: 'NORMAL',
    angle: [-150, -30],
  });
  fx.burst(orb.x, orb.y - 20, {
    tex: TEX.spark,
    tint: [0xff7ab8, 0xffd24a, 0x7fd0ff, 0x9affc8, 0xffffff],
    count: 26,
    speed: [90, 300],
    life: [700, 1100],
    scale: [0.8, 0],
    gravity: 380,
  });
  const b = ctx.body(step.side);
  fx.float(b.x, b.y - 120, 'BLUFF!', { color: '#ff8fc8', size: 56 });
  await ctx.wait(dur * 0.3);
}

/** Mirror shield: the incoming bolt hits it and glints; the bounce is the next projectile step. */
export async function reflectEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'reflect' }>,
  dur: number,
): Promise<void> {
  const { scene, fx } = ctx;
  const b = ctx.body(step.side);
  const dir = dirOf(step.side);
  const mx = b.x + dir * 64;
  const color = ELEMENT_COLORS[step.element].main;
  const g = scene.add.graphics().setDepth(63);
  const p = new Pen(g);
  const hexPts: Pt[] = [0, 1, 2, 3, 4, 5].map((i): Pt => [
    Math.cos((i * Math.PI) / 3 + Math.PI / 6) * 44,
    Math.sin((i * Math.PI) / 3 + Math.PI / 6) * 58,
  ]);
  p.fill(0xcfeaff, 0.28).poly(hexPts);
  p.line(4, 0xffffff, 0.95).stroke(hexPts, true);
  p.line(2, 0x8fdcff, 0.9).seg([-18, -30], [8, -4]).seg([-6, -34], [20, -8]);
  g.setPosition(mx, b.y - 10)
    .setScale(0.2, 0.2)
    .setAlpha(0);
  void ctx.tw({
    targets: g,
    scaleX: 1,
    scaleY: 1,
    alpha: 1,
    duration: dur * 0.25,
    ease: 'Back.easeOut',
  });
  // incoming bolt
  const from = ctx.orb(step.attacker);
  const bolt = scene.add
    .image(from.x, from.y, TEX.dot)
    .setTint(color)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setDepth(60)
    .setScale(0.7);
  await ctx.wait(dur * 0.1);
  await ctx.tw({
    targets: bolt,
    x: mx - dir * 6,
    y: b.y - 10,
    duration: dur * 0.3,
    ease: 'Quad.easeIn',
  });
  bolt.destroy();
  fx.ring(mx, b.y - 10, 0xffffff, 2.2, 380, { depth: 64 });
  fx.glow(mx, b.y - 10, 0xffffff, 4, 360, 64);
  fx.burst(mx, b.y - 10, {
    tex: TEX.spark,
    tint: [0xffffff, 0x8fdcff, color],
    count: 12,
    speed: [80, 220],
    life: 420,
    scale: [0.6, 0],
  });
  fx.float(mx, b.y - 90, 'REFLECTED!', { color: '#bfeaff', size: 38 });
  await ctx.wait(dur * 0.2);
  await ctx.tw({ targets: g, alpha: 0, duration: dur * 0.18 });
  g.destroy();
}

const PASSIVE_COLORS: Readonly<Record<ReturnType<typeof passiveIconKind>, number[]>> = {
  flames: [0xff7a2f, 0xffd24a],
  snow: [0x9be7ff, 0xffffff],
  sparks: [0xffe14d, 0xffffff],
  wisps: [0x9affc8, 0xb86aff],
  barrier: [0xffd24a, 0xfff3b0],
  shimmer: [0xdfffff, 0x9af0ff],
};

/** Small icon pop for a passive trigger. */
export async function passiveEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'passive' }>,
  dur: number,
): Promise<void> {
  const { fx } = ctx;
  const b = ctx.body(step.side);
  const icon = passiveIconKind(step.passive, step.effect);
  const tints = PASSIVE_COLORS[icon];
  const x = b.x;
  const y = b.y - 20;
  switch (icon) {
    case 'flames':
      fx.burst(x, y + 20, {
        tint: tints,
        count: 10,
        speed: [30, 100],
        life: 520,
        scale: [0.9, 0],
        gravity: -120,
        angle: [-120, -60],
      });
      break;
    case 'snow':
      fx.burst(x, y, {
        tex: TEX.spark,
        tint: tints,
        count: 10,
        speed: [30, 110],
        life: 600,
        scale: [0.6, 0],
        gravity: 60,
      });
      break;
    case 'sparks':
      fx.burst(x, y - 30, {
        tex: TEX.spark,
        tint: tints,
        count: 12,
        speed: [60, 190],
        life: 380,
        scale: [0.6, 0],
      });
      break;
    case 'wisps':
      fx.burst(x, y + 10, {
        tint: tints,
        count: 8,
        speed: [20, 60],
        life: 800,
        scale: [0.7, 0.1],
        gravity: -90,
        angle: [-130, -50],
      });
      break;
    case 'barrier':
      fx.ring(x, y, 0xffd24a, 2.6, 620, { depth: 44 });
      fx.glow(x, y, 0xffd24a, 5, 620, 44);
      fx.burst(x, y, {
        tex: TEX.spark,
        tint: tints,
        count: 14,
        speed: [60, 190],
        life: 560,
        scale: [0.7, 0],
      });
      break;
    case 'shimmer':
      fx.ring(x, y, 0xdfffff, 1.8, 520, { squash: 1.6, depth: 44 });
      fx.burst(x, y, {
        tex: TEX.spark,
        tint: tints,
        count: 10,
        speed: [20, 90],
        life: 700,
        scale: [0.5, 0],
      });
      break;
  }
  const d = PASSIVE_DISPLAY[step.passive];
  fx.float(x, y - 70, passiveLabel(d.name, d.stackLabel, step.effect, step.stacks), {
    color: icon === 'barrier' ? '#ffd24a' : '#ffffff',
    size: 22,
  });
  await ctx.wait(dur);
}

/** Mana storm / healing spring sparkles at the player. */
export async function eventEffect(
  ctx: ArenaCtx,
  step: Extract<VisualStep, { kind: 'event_effect' }>,
  dur: number,
): Promise<void> {
  const { fx } = ctx;
  const b = ctx.body(step.side);
  const mana = step.resource === 'mana';
  fx.burst(b.x, b.y + 30, {
    tex: TEX.spark,
    tint: mana ? [0x5aa8ff, 0xcfe6ff] : [0x6fe3a0, 0xeaffe0],
    count: 12,
    speed: [30, 110],
    life: 800,
    scale: [0.6, 0],
    gravity: -60,
    angle: [-150, -30],
  });
  fx.float(b.x, b.y - 100, mana ? `+${String(step.amount)} mana` : `+${String(step.amount)}`, {
    color: mana ? '#7fb8ff' : '#7dffa8',
    size: 30,
  });
  await ctx.wait(dur);
}
