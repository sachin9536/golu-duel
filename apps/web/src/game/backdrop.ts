/**
 * Layered parallax backdrop, themed per arena (see arenaThemes.ts): sky, stars, celestial body,
 * ridges, arena props, fog, floating rune platforms and ambient particles. Drawn from code;
 * `update` animates it by math (no per-object tweens to clean up). `setArena` rebuilds every
 * object the backdrop owns, so the Phaser scene never has to be recreated.
 */
import Phaser from 'phaser';
import type { ArenaId } from '@golu/combat-engine';
import { Pen, type Pt } from './pen';
import { TEX } from './fx';
import { mix, shade } from './fxMath';
import {
  DEFAULT_ARENA_ID,
  driftPosition,
  lightningAlpha,
  seededRng as rng,
  themeFor,
  type ArenaTheme,
  type DriftSpec,
  type PropKind,
} from './arenaThemes';

export const ARENA_W = 800;
export const ARENA_H = 450;
export const GROUND_Y = 350;

type Side = 'left' | 'right';

interface Star {
  img: Phaser.GameObjects.Image;
  base: number;
  speed: number;
  phase: number;
}
interface Mote {
  img: Phaser.GameObjects.Image;
  spec: DriftSpec;
  alpha: number;
}
interface Pulser {
  img: Phaser.GameObjects.Image;
  base: number;
  amp: number;
  speed: number;
  phase: number;
}
interface Swayer {
  obj: Phaser.GameObjects.Graphics;
  amp: number;
  speed: number;
  phase: number;
}
interface Fog {
  img: Phaser.GameObjects.Image;
  x0: number;
  speed: number;
  span: number;
}
interface Platform {
  rune: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  rocks: Phaser.GameObjects.Graphics;
  baseY: number;
}

function ridge(
  seed: number,
  x0: number,
  x1: number,
  baseY: number,
  amp: number,
  step: number,
): Pt[] {
  const r = rng(seed);
  const pts: Pt[] = [];
  for (let x = x0; x <= x1; x += step)
    pts.push([x, baseY - r() * amp - (x % (step * 2) ? 0 : amp * 0.3)]);
  return pts;
}

export class ArenaBackdrop {
  private stars: Star[] = [];
  private motes: Mote[] = [];
  private fogs: Fog[] = [];
  private pulsers: Pulser[] = [];
  private swayers: Swayer[] = [];
  private platforms: Partial<Record<Side, Platform>> = {};
  private layers: Array<{ obj: Phaser.GameObjects.Graphics; amp: number; speed: number }> = [];
  private moonGlow: Phaser.GameObjects.Image | null = null;
  private lightning: Phaser.GameObjects.Rectangle | null = null;
  private extras: Array<(t: number, animate: boolean) => void> = [];
  private owned: Phaser.GameObjects.GameObject[] = [];
  private theme: ArenaTheme;
  private readonly sideColor: Partial<Record<Side, number>> = {};
  private animate = true;
  private platformX = { left: 205, right: 595 };

  constructor(
    private readonly scene: Phaser.Scene,
    arenaId: ArenaId = DEFAULT_ARENA_ID,
  ) {
    this.theme = themeFor(arenaId);
    this.build();
  }

  get arenaId(): ArenaId {
    return this.theme.id;
  }

  /** Switches to another arena's scenery (no-op when it is already shown). */
  setArena(id: ArenaId): void {
    if (id === this.theme.id) return;
    this.rebuild(id);
  }

  /** Moves the two wizard platforms (portrait stands the wizards closer together). */
  setPlatformX(left: number, right: number): void {
    if (left === this.platformX.left && right === this.platformX.right) return;
    this.platformX = { left, right };
    this.rebuild(this.theme.id);
  }

  private rebuild(id: ArenaId): void {
    for (const o of this.owned) o.destroy();
    this.owned = [];
    this.stars = [];
    this.motes = [];
    this.fogs = [];
    this.pulsers = [];
    this.swayers = [];
    this.platforms = {};
    this.layers = [];
    this.extras = [];
    this.moonGlow = null;
    this.lightning = null;
    this.theme = themeFor(id);
    this.build();
    this.update(this.scene.time.now, this.animate);
  }

  /** Runs `draw` and remembers every display object it added, so setArena can remove them. */
  private build(): void {
    const before = new Set<Phaser.GameObjects.GameObject>(this.scene.children.list);
    const t = this.theme;
    this.drawSky();
    if (t.stars) this.drawStars();
    for (const p of t.props) this.drawFar(p);
    this.drawRidges();
    for (const p of t.props) this.drawNear(p);
    this.drawFog();
    this.drawAmbient();
    this.drawLife();
    this.buildPlatform('left', this.platformX.left);
    this.buildPlatform('right', this.platformX.right);
    for (const side of ['left', 'right'] as const) {
      const c = this.sideColor[side];
      if (c !== undefined) this.setPlatformColor(side, c);
    }
    this.drawWash();
    this.owned = this.scene.children.list.filter((o) => !before.has(o));
  }

  // ------------------------------------------------------------------ sky

  private drawSky(): void {
    const g = this.scene.add.graphics().setDepth(0).setScrollFactor(0);
    const [top, mid, low] = this.theme.sky;
    const bands = 28;
    for (let i = 0; i < bands; i += 1) {
      const t = i / (bands - 1);
      const c = t < 0.6 ? mix(top, mid, t / 0.6) : mix(mid, low, (t - 0.6) / 0.4);
      g.fillStyle(c, 1);
      g.fillRect(
        -200,
        (i * (ARENA_H + 40)) / bands - 20,
        ARENA_W + 400,
        (ARENA_H + 40) / bands + 2,
      );
    }
    this.scene.add
      .image(ARENA_W / 2, 300, TEX.dot)
      .setTint(this.theme.horizon)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(1)
      .setScrollFactor(0.1)
      .setScale(14, 3)
      .setAlpha(this.theme.id === 'volcanic_crater' ? 0.4 : 0.22);
  }

  private drawStars(): void {
    const r = rng(77);
    for (let i = 0; i < 70; i += 1) {
      const big = i % 9 === 0;
      const img = this.scene.add
        .image(-40 + r() * (ARENA_W + 80), r() * 250, big ? TEX.spark : TEX.dot)
        .setDepth(1)
        .setScrollFactor(0.05)
        .setTint(big ? 0xfff1b8 : 0xdde6ff)
        .setScale(big ? 0.28 : 0.07 + r() * 0.07);
      this.stars.push({ img, base: 0.35 + r() * 0.65, speed: 0.6 + r() * 2.2, phase: r() * 6.28 });
    }
  }

  private pulse(img: Phaser.GameObjects.Image, base: number, amp: number, speed = 0.8): void {
    this.pulsers.push({ img, base, amp, speed, phase: this.pulsers.length * 1.7 });
  }

  // ------------------------------------------------------------------ props

  /** Props that sit in the sky or far behind the ridges. */
  private drawFar(kind: PropKind): void {
    const sc = this.scene;
    switch (kind) {
      case 'moon': {
        const mx = this.theme.id === 'haunted_forest' ? 300 : 640;
        const my = 150;
        const tint = this.theme.id === 'haunted_forest' ? 0xbfffd8 : 0xfff1b8;
        this.moonGlow = sc.add
          .image(mx, my, TEX.dot)
          .setTint(tint)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(1)
          .setScrollFactor(0.08)
          .setScale(6)
          .setAlpha(0.45);
        const g = sc.add.graphics().setDepth(2).setScrollFactor(0.08);
        const p = new Pen(g);
        p.fill(mix(tint, 0x000000, 0.1)).circle(mx, my, 34);
        p.fill(mix(tint, 0xffffff, 0.5)).circle(mx - 3, my - 3, 31);
        p.fill(mix(tint, 0x6a6a40, 0.3), 0.6)
          .circle(mx - 12, my + 8, 6)
          .circle(mx + 6, my - 12, 4)
          .circle(mx + 10, my + 12, 5);
        break;
      }
      case 'volcano': {
        const g = sc.add.graphics().setDepth(2).setScrollFactor(0.15);
        const p = new Pen(g);
        p.fill(0x5a2216).poly([
          [380, 330],
          [500, 190],
          [540, 160],
          [610, 160],
          [650, 190],
          [780, 330],
        ]);
        p.fill(0x7a3020, 0.8).poly([
          [540, 160],
          [610, 160],
          [650, 190],
          [600, 200],
          [560, 190],
        ]);
        p.fill(0xff6a1f).ellipse(575, 160, 70, 14);
        p.fill(0xffd27a).ellipse(575, 160, 44, 8);
        p.line(3, 0xff7a2a, 0.8).stroke([
          [560, 164],
          [540, 215],
          [520, 262],
          [490, 320],
        ]);
        p.line(2, 0xff9a3a, 0.7).stroke([
          [592, 166],
          [610, 220],
          [640, 275],
          [668, 322],
        ]);
        const glow = sc.add
          .image(575, 150, TEX.dot)
          .setTint(0xff6a1f)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(2)
          .setScrollFactor(0.15)
          .setScale(7, 4)
          .setAlpha(0.45);
        this.pulse(glow, 0.45, 0.12, 1.1);
        break;
      }
      case 'aurora': {
        const cols = [0x6affc8, 0x7ab8ff, 0xc8a0ff];
        cols.forEach((c, i) => {
          const img = sc.add
            .image(180 + i * 220, 70 + i * 22, TEX.dot)
            .setTint(c)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setDepth(1)
            .setScrollFactor(0.06)
            .setScale(11, 1.2)
            .setAngle(-8 + i * 6)
            .setAlpha(0.2);
          this.pulse(img, 0.2, 0.1, 0.5 + i * 0.15);
        });
        break;
      }
      case 'pillars': {
        // distant columns on the ridge line
        const g = sc.add.graphics().setDepth(3).setScrollFactor(0.35);
        const p = new Pen(g);
        const royal = this.theme.id === 'royal_palace';
        const col = royal ? 0xb89ac8 : 0x30305a;
        const lite = royal ? 0xe8d8f4 : 0x4a4a80;
        [60, 190, 360, 450, 610, 740].forEach((x, i) => {
          const h = (royal ? 150 : 120) + (i % 3) * 22;
          const top = 340 - h;
          p.fill(col).rect(x - 12, top, 24, h);
          p.fill(lite).rect(x - 12, top, 7, h);
          p.fill(col)
            .rect(x - 18, top - 8, 36, 10)
            .rect(x - 16, 332, 32, 10);
          if (royal)
            p.fill(0xffd24a)
              .rect(x - 12, top + 20, 24, 4)
              .rect(x - 12, top + h - 30, 24, 4);
          else if (i % 2)
            p.fill(0x08081a).poly([
              [x - 18, top - 8],
              [x - 6, top - 22],
              [x + 2, top - 4],
              [x + 18, top - 14],
              [x + 18, top - 2],
              [x - 18, top - 2],
            ]);
        });
        break;
      }
      case 'light_shafts': {
        const warm = this.theme.id === 'royal_palace';
        [120, 330, 540, 700].forEach((x, i) => {
          const g = sc.add
            .graphics()
            .setDepth(5)
            .setScrollFactor(0.3)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setAlpha(warm ? 0.1 : 0.12);
          const p = new Pen(g);
          p.fill(warm ? 0xffe9a0 : 0x9af0ff).poly([
            [x - 14, -20],
            [x + 14, -20],
            [x + 90 + i * 8, 420],
            [x - 40 + i * 8, 420],
          ]);
          this.swayers.push({ obj: g, amp: 1.2, speed: 0.3 + i * 0.07, phase: i * 1.3 });
        });
        break;
      }
      default:
        break;
    }
  }

  /** Props placed on or in front of the ridges, behind the fog and platforms. */
  private drawNear(kind: PropKind): void {
    const sc = this.scene;
    switch (kind) {
      case 'lava': {
        const g = sc.add.graphics().setDepth(5).setScrollFactor(0.7);
        const p = new Pen(g);
        p.fill(0xff4a10, 0.55).rect(-140, 400, 1080, 70);
        p.line(4, 0xff8a2a, 0.9).stroke([
          [-140, 404],
          [100, 410],
          [300, 402],
          [520, 412],
          [740, 404],
          [940, 408],
        ]);
        p.line(2, 0xffe08a, 0.8).stroke([
          [-140, 404],
          [100, 410],
          [300, 402],
          [520, 412],
          [740, 404],
          [940, 408],
        ]);
        const glow = sc.add
          .image(ARENA_W / 2, 420, TEX.dot)
          .setTint(0xff5a1f)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(5)
          .setScrollFactor(0.7)
          .setScale(16, 2.4)
          .setAlpha(0.5);
        this.pulse(glow, 0.5, 0.15, 1.3);
        break;
      }
      case 'ice_crystals': {
        const g = sc.add.graphics().setDepth(5).setScrollFactor(0.7);
        const p = new Pen(g);
        const r = rng(41);
        for (let i = 0; i < 9; i += 1) {
          const x = -60 + i * 105 + r() * 40;
          const base = 398;
          const n = 2 + Math.floor(r() * 2);
          for (let k = 0; k < n; k += 1) {
            const h = 36 + r() * 60;
            const w = 8 + r() * 8;
            const cx = x + (k - 1) * 14;
            p.fill(0x8fdcff, 0.85).poly([
              [cx - w, base],
              [cx - w * 0.6, base - h * 0.8],
              [cx, base - h],
              [cx + w * 0.7, base - h * 0.75],
              [cx + w, base],
            ]);
            p.fill(0xeaffff, 0.7).poly([
              [cx - w * 0.3, base],
              [cx - w * 0.4, base - h * 0.7],
              [cx, base - h * 0.95],
              [cx, base],
            ]);
          }
        }
        break;
      }
      case 'dead_trees': {
        const g = sc.add.graphics().setDepth(4).setScrollFactor(0.6);
        const p = new Pen(g);
        const r = rng(17);
        const branch = (
          x: number,
          y: number,
          a: number,
          len: number,
          w: number,
          d: number,
        ): void => {
          const x2 = x + Math.cos(a) * len;
          const y2 = y + Math.sin(a) * len;
          p.line(w, 0x050d0a, 1).seg([x, y], [x2, y2]);
          if (d > 0 && len > 6) {
            branch(x2, y2, a - 0.5 - r() * 0.4, len * 0.72, w * 0.7, d - 1);
            branch(x2, y2, a + 0.45 + r() * 0.4, len * 0.7, w * 0.7, d - 1);
          }
        };
        for (let i = 0; i < 7; i += 1) {
          const x = -20 + i * 140 + r() * 60;
          branch(x, 400, -Math.PI / 2 + (r() - 0.5) * 0.3, 40 + r() * 26, 7, 4);
        }
        break;
      }
      case 'banners': {
        [150, 330, 470, 650].forEach((x, i) => {
          const g = sc.add.graphics().setDepth(5).setScrollFactor(0.4);
          const p = new Pen(g);
          p.fill(0xffd24a).rect(-18, -3, 36, 5);
          p.fill(i % 2 ? 0x8a1a3a : 0x6a1a7a).poly([
            [-15, 2],
            [15, 2],
            [15, 78],
            [0, 64],
            [-15, 78],
          ]);
          p.fill(0xffd24a).circle(0, 28, 7);
          p.fill(0xfff3b0).circle(-1, 27, 3);
          g.setPosition(x, 40 + (i % 2) * 10);
          this.swayers.push({ obj: g, amp: 2.2, speed: 0.9 + i * 0.1, phase: i });
        });
        break;
      }
      case 'kelp': {
        const r = rng(23);
        for (let i = 0; i < 11; i += 1) {
          const x = -20 + i * 85 + r() * 30;
          const h = 70 + r() * 90;
          const g = sc.add
            .graphics()
            .setDepth(i % 2 ? 5 : 14)
            .setScrollFactor(0.8);
          const p = new Pen(g);
          const pts: Pt[] = [];
          for (let k = 0; k <= 8; k += 1) pts.push([Math.sin(k * 0.9) * 8, -(k * h) / 8]);
          p.line(6, i % 2 ? 0x0e5a50 : 0x1a7a60, 0.9).stroke(pts);
          g.setPosition(x, 440);
          this.swayers.push({ obj: g, amp: 4, speed: 0.6 + r() * 0.4, phase: r() * 6 });
        }
        break;
      }
      default:
        break;
    }
  }

  private drawRidges(): void {
    const t = this.theme;
    const [far, near, hill, valleyCol] = t.ridges;
    const snow = t.id === 'moonlit_plains' || t.id === 'frozen_tundra';
    const defs = [
      { seed: 11, y: 270, amp: 120, step: 55, color: far, sf: 0.2, snow, depth: 2, speed: 0.15 },
      {
        seed: 29,
        y: 310,
        amp: 90,
        step: 70,
        color: near,
        sf: 0.4,
        snow: false,
        depth: 3,
        speed: 0.1,
      },
    ];
    // a volcano replaces the far ridge silhouette partly; the ridge stays but is lower
    for (const d of defs) {
      const g = this.scene.add.graphics().setDepth(d.depth).setScrollFactor(d.sf);
      const pts = ridge(d.seed, -140, 940, d.y, d.amp, d.step);
      const p = new Pen(g);
      p.fill(d.color).poly([[-140, 460], ...pts, [940, 460]]);
      p.fill(shade(d.color, 1.35), 0.55);
      for (let i = 1; i < pts.length - 1; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        if (a && b && a[1] < d.y - d.amp * 0.55) {
          p.tri(a, b, [a[0] + 8, a[1] + (d.snow ? 26 : 14)]);
          if (d.snow)
            p.fill(0xe7e3ff, 0.8)
              .tri([a[0] - 10, a[1] + 16], a, [a[0] + 10, a[1] + 16])
              .fill(shade(d.color, 1.35), 0.55);
        }
      }
      this.layers.push({ obj: g, amp: 4, speed: d.speed });
    }
    const hills = this.scene.add.graphics().setDepth(4).setScrollFactor(0.65);
    const hp = new Pen(hills);
    const hpts: Pt[] = [];
    for (let x = -120; x <= 920; x += 20)
      hpts.push([x, 372 + Math.sin(x * 0.012) * 26 + Math.sin(x * 0.031) * 8]);
    hp.fill(hill).poly([[-120, 470], ...hpts, [920, 470]]);
    hp.line(2, t.rim, 0.5).stroke(hpts);
    if (t.id === 'moonlit_plains') {
      const tr = rng(5);
      for (let i = 0; i < 26; i += 1) {
        const x = -100 + tr() * 1000;
        const y = 372 + Math.sin(x * 0.012) * 26 + Math.sin(x * 0.031) * 8;
        const h = 16 + tr() * 22;
        hp.fill(0x120a30).tri([x - h * 0.28, y + 3], [x + h * 0.28, y + 3], [x, y - h]);
        hp.tri([x - h * 0.22, y - h * 0.35], [x + h * 0.22, y - h * 0.35], [x, y - h * 1.2]);
      }
    }
    this.layers.push({ obj: hills, amp: 3, speed: 0.2 });
    const valley = this.scene.add.graphics().setDepth(5).setScrollFactor(0.8);
    const vp = new Pen(valley);
    vp.fill(valleyCol, 0.92).rect(-140, 408, 1080, 80);
    vp.fill(valleyCol, 0.5).rect(-140, 396, 1080, 14);
  }

  private drawFog(): void {
    const t = this.theme;
    const specs = [
      { y: 355, depth: 6, sf: 0.85, a: 0.22, s: 9 },
      { y: 392, depth: 7, sf: 0.95, a: 0.2, s: 8 },
      { y: 418, depth: 14, sf: 1.1, a: 0.14, s: 10 },
    ];
    specs.forEach((sp, li) => {
      for (let i = 0; i < 3; i += 1) {
        const img = this.scene.add
          .image(0, sp.y, TEX.dot)
          .setTint(li === 2 ? t.fog[1] : t.fog[0])
          .setDepth(sp.depth)
          .setScrollFactor(sp.sf)
          .setScale(sp.s, 1.5)
          .setAlpha(Math.min(0.6, sp.a * t.fogAlpha));
        this.fogs.push({ img, x0: i * 380 - 120, speed: 4 + li * 3 + i, span: 1140 });
      }
    });
  }

  private drawAmbient(): void {
    const t = this.theme;
    const r = rng(303);
    for (let i = 0; i < t.ambientCount; i += 1) {
      const tint = t.ambientTint[i % t.ambientTint.length] ?? 0xffffff;
      let tex: string = TEX.dot;
      let alpha = 0.7;
      let depth = 12;
      let sx = 0.28;
      let sy = 0.28;
      switch (t.ambient) {
        case 'rain':
          sx = 0.025;
          sy = 0.4;
          alpha = 0.45;
          depth = i % 3 === 0 ? 15 : 12;
          break;
        case 'snow':
          sx = sy = 0.08 + r() * 0.1;
          alpha = 0.85;
          depth = i % 4 === 0 ? 15 : 12;
          break;
        case 'embers':
          sx = sy = 0.08 + r() * 0.12;
          alpha = 0.9;
          break;
        case 'bubbles':
          tex = TEX.ring;
          sx = sy = 0.05 + r() * 0.09;
          alpha = 0.6;
          break;
        case 'gold_dust':
          tex = TEX.spark;
          sx = sy = 0.1 + r() * 0.12;
          alpha = 0.8;
          break;
        case 'wisps':
          sx = sy = 0.34 + r() * 0.2;
          alpha = 0.6;
          break;
        case 'fireflies':
          break;
      }
      const img = this.scene.add
        .image(0, 0, tex)
        .setTint(tint)
        .setBlendMode(t.ambient === 'snow' ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.ADD)
        .setDepth(depth)
        .setScale(sx, sy);
      this.motes.push({
        img,
        alpha,
        spec: { u: r(), v: r(), speed: 0.6 + r() * 0.9, phase: r() * 6.28 },
      });
    }
  }

  /** Extra sky life: drifting clouds, slow light shafts, flyers and shooting stars. */
  private drawLife(): void {
    const t = this.theme;
    const r = rng(777);
    const [, mid, low] = t.sky;
    // Clouds: soft wide ellipses drifting across the upper sky, wrapped.
    for (let i = 0; i < 5; i += 1) {
      const y = 40 + r() * 140;
      const speed = 5 + r() * 9;
      const x0 = r() * 1100;
      const img = this.scene.add
        .image(0, y, TEX.dot)
        .setTint(mix(low, 0xffffff, 0.35))
        .setDepth(1)
        .setScrollFactor(0.4)
        .setScale(4 + r() * 4, 0.7 + r() * 0.6)
        .setAlpha(0.12 + r() * 0.1);
      this.extras.push((tt, an) => {
        img.x = (an ? (x0 + tt * speed) % 1100 : x0) - 150;
      });
    }
    // Light shafts: slanted additive beams that breathe.
    for (let i = 0; i < 3; i += 1) {
      const x = 120 + i * 280 + r() * 60;
      const beam = this.scene.add
        .rectangle(x, 150, 70 + r() * 50, 520, mix(mid, 0xffffff, 0.5), 1)
        .setAngle(-18 + r() * 8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(2)
        .setAlpha(0);
      const ph = r() * 6.28;
      const sp = 0.25 + r() * 0.3;
      this.extras.push((tt, an) => {
        beam.setAlpha(an ? 0.035 + 0.03 * Math.sin(tt * sp + ph) : 0.04);
        beam.x = x + (an ? Math.sin(tt * 0.1 + ph) * 18 : 0);
      });
    }
    // Flyers (birds by day, bats by night): flapping V shapes crossing the sky.
    const night = t.stars;
    for (let i = 0; i < 3; i += 1) {
      const g = this.scene.add.graphics().setDepth(3).setScrollFactor(0.6);
      const y0 = 60 + r() * 110;
      const speed = 28 + r() * 22;
      const off = r() * 1000;
      const sz = 5 + r() * 4;
      const col = night ? 0x120a24 : 0x1c2340;
      this.extras.push((tt, an) => {
        const flap = an ? Math.sin(tt * 7 + i) : 0.3;
        g.clear();
        g.lineStyle(2, col, 0.85);
        g.beginPath();
        g.moveTo(-sz, -sz * 0.5 * flap);
        g.lineTo(0, sz * 0.3);
        g.lineTo(sz, -sz * 0.5 * flap);
        g.strokePath();
        g.x = (an ? (off + tt * speed) % 1000 : off) - 100;
        g.y = y0 + (an ? Math.sin(tt * 0.6 + i) * 10 : 0);
      });
    }
    // Shooting star on starry skies: a quick streak every ~9s.
    if (t.stars) {
      const streak = this.scene.add
        .image(0, 0, TEX.spark)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(1)
        .setScale(0.5, 0.12)
        .setAngle(28)
        .setAlpha(0);
      this.extras.push((tt, an) => {
        const c = an ? (tt % 9) / 1.1 : 2;
        if (c >= 1) return void streak.setAlpha(0);
        streak.setPosition(120 + c * 380, 20 + c * 200).setAlpha(Math.sin(c * Math.PI) * 0.9);
      });
    }
  }

  private drawWash(): void {
    const [color, alpha] = this.theme.wash;
    if (alpha > 0)
      this.scene.add
        .rectangle(ARENA_W / 2, ARENA_H / 2, 1200, 700, color, alpha)
        .setDepth(48)
        .setScrollFactor(0);
    if (this.theme.lightning)
      this.lightning = this.scene.add
        .rectangle(ARENA_W / 2, ARENA_H / 2, 1200, 700, 0xdfe8ff, 1)
        .setDepth(49)
        .setScrollFactor(0)
        .setAlpha(0);
  }

  // ------------------------------------------------------------------ platforms

  private buildPlatform(side: Side, x: number): void {
    const y = GROUND_Y;
    const pc = this.theme.platform;
    const under = this.scene.add.graphics().setDepth(8);
    const rocks = this.scene.add.graphics().setDepth(8);
    const p = new Pen(under);
    const glow = this.scene.add
      .image(x, y + 60, TEX.dot)
      .setTint(pc.glow)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(7)
      .setScale(5, 2)
      .setAlpha(0.28);
    p.fill(pc.under).poly([
      [x - 128, y + 10],
      [x + 128, y + 10],
      [x + 90, y + 40],
      [x + 40, y + 70],
      [x + 8, y + 102],
      [x - 14, y + 74],
      [x - 52, y + 58],
      [x - 96, y + 36],
    ]);
    p.fill(pc.underLight).poly([
      [x - 128, y + 10],
      [x - 20, y + 10],
      [x - 14, y + 74],
      [x - 52, y + 58],
      [x - 96, y + 36],
    ]);
    p.fill(pc.side).rect(x - 128, y + 2, 256, 14);
    p.fill(mix(pc.side, pc.under, 0.4)).ellipse(x, y + 16, 256, 26);
    p.fill(pc.top).ellipse(x, y + 4, 256, 40);
    p.fill(pc.topLight).ellipse(x, y + 1, 232, 32);
    if (this.theme.id === 'royal_palace') {
      p.line(2, 0xffd24a, 0.9).arcStroke(x, y + 1, 104, Math.PI * 0.05, Math.PI * 0.95);
      p.fill(0xffd24a).rect(x - 128, y + 12, 256, 3);
    }
    const rune = this.scene.add
      .image(x, y + 3, TEX.ring)
      .setTint(pc.rune)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9)
      .setScale(1.25, 0.34)
      .setAlpha(0.8);
    this.platforms[side] = { rune, glow, rocks, baseY: y };
    const rp = new Pen(rocks);
    for (const [dx, dy, s] of [
      [-150, 70, 9],
      [150, 62, 11],
      [-110, 96, 6],
    ] as const) {
      rp.fill(shade(pc.under, 1.2)).poly([
        [dx - s, dy],
        [dx, dy - s * 1.1],
        [dx + s, dy - 2],
        [dx + s * 0.6, dy + s],
        [dx - s * 0.5, dy + s * 0.8],
      ]);
    }
    rocks.setPosition(x, y);
  }

  /** Tints the platform rune ring with the wizard's colour. */
  setPlatformColor(side: Side, color: number): void {
    this.sideColor[side] = color;
    const p = this.platforms[side];
    if (!p) return;
    p.rune.setTint(mix(color, 0xffffff, 0.35));
    p.glow.setTint(color);
  }

  // ------------------------------------------------------------------ animation

  update(timeMs: number, animate: boolean): void {
    this.animate = animate;
    const t = timeMs / 1000;
    for (const s of this.stars)
      s.img.setAlpha(animate ? s.base * (0.55 + 0.45 * Math.sin(t * s.speed + s.phase)) : s.base);
    if (this.moonGlow) this.moonGlow.setAlpha(animate ? 0.42 + 0.06 * Math.sin(t * 0.8) : 0.45);
    for (const l of this.layers) l.obj.x = animate ? Math.sin(t * l.speed) * l.amp : 0;
    for (const f of this.fogs) {
      const x = animate ? (f.x0 + t * f.speed) % f.span : f.x0;
      f.img.x = x - 150;
    }
    for (const pu of this.pulsers)
      pu.img.setAlpha(animate ? pu.base + pu.amp * Math.sin(t * pu.speed + pu.phase) : pu.base);
    for (const sw of this.swayers)
      sw.obj.setAngle(animate ? Math.sin(t * sw.speed + sw.phase) * sw.amp : 0);
    const kind = this.theme.ambient;
    for (const m of this.motes) {
      const pos = driftPosition(kind, m.spec, animate ? t : 0);
      m.img.setPosition(pos.x, pos.y);
      if (kind === 'fireflies' || kind === 'wisps')
        m.img.setAlpha(
          animate ? 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.7 + m.spec.phase * 3)) : 0.6,
        );
      else m.img.setAlpha(m.alpha);
    }
    for (const ex of this.extras) ex(t, animate);
    this.lightning?.setAlpha(animate ? lightningAlpha(t) : 0);
    for (const side of ['left', 'right'] as const) {
      const p = this.platforms[side];
      if (!p) continue;
      p.rune.setAlpha(animate ? 0.6 + 0.3 * Math.sin(t * 1.6 + (side === 'left' ? 0 : 2)) : 0.8);
      p.rocks.y = p.baseY + (animate ? Math.sin(t * 1.2 + (side === 'left' ? 0 : 1.5)) * 6 : 0);
    }
  }
}
