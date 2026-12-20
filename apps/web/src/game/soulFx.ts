/**
 * Phaser side of the wizards' "soul" (decisions in soulSpec.ts): the Overdrive aura, idle quirks,
 * impatience, sweat/shiver, comic reactions and the victory/defeat flourishes. One SoulLayer per
 * wizard. Calm (reduced) mode: no shakes, squash, bounce or pulses, only static glow/icons.
 */
import Phaser from 'phaser';
import { TEX, type Fx } from './fx';
import { Pen } from './pen';
import {
  dizzyStar,
  impatientCue,
  nextQuirkDelayMs,
  overdriveAura,
  smugLine,
  type IdleQuirkId,
  type Mood,
  type SoulCue,
} from './soulSpec';
import { GROUND_Y } from './backdrop';
import { orbWorldPoint, type WizardRig } from './wizardArt';

export interface SoulState {
  overdrive: boolean;
  mood: Mood;
  victor: boolean;
  defeated: boolean;
}

interface Star {
  img: Phaser.GameObjects.Image;
}

const HEAD_Y = -112;

export class SoulLayer {
  private state: SoulState = {
    overdrive: false,
    mood: { sweat: false, shiver: false },
    victor: false,
    defeated: false,
  };
  private builtReduced = false;
  private aura: Phaser.GameObjects.Image | null = null;
  private core: Phaser.GameObjects.Image | null = null;
  private sparks: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private drops: Phaser.GameObjects.Image[] = [];
  private cloud: Phaser.GameObjects.Container | null = null;
  private rain: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
  private stars: Star[] = [];
  private starsUntil = 0;
  private starsFrom = 0;
  private nextQuirkAt = 0;
  private quirkSeq = 0;
  private lastCycle = -1;
  private smugCount = 0;
  private shivering = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly fx: Fx,
    private readonly rig: WizardRig,
    private readonly x: number,
    private readonly dir: 1 | -1,
    private readonly seed: number,
    private readonly quirk: IdleQuirkId,
  ) {}

  get current(): SoulState {
    return this.state;
  }

  // ------------------------------------------------------------------ persistent state

  setState(next: SoulState, reduced: boolean): void {
    this.state = next;
    if (reduced !== this.builtReduced) {
      this.clearAura();
      this.clearCloud();
      this.builtReduced = reduced;
    }
    if (next.overdrive && !this.aura) this.buildAura(reduced);
    else if (!next.overdrive && this.aura) this.clearAura();
    this.syncDrops(next.mood.sweat);
    if (!next.mood.shiver) this.unshiver();
    if (next.defeated && !this.cloud) this.buildCloud(reduced);
    else if (!next.defeated && this.cloud) this.clearCloud();
  }

  private buildAura(reduced: boolean): void {
    this.aura = this.scene.add
      .image(this.x, GROUND_Y - 92, TEX.dot)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9);
    this.core = this.scene.add
      .image(this.x, GROUND_Y - 88, TEX.dot)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xfff2b0)
      .setScale(1.1, 2.1)
      .setAlpha(0.3)
      .setDepth(9);
    const look = overdriveAura(0, false);
    this.aura.setTint(look.tint).setAlpha(look.alpha).setScale(look.scaleX, look.scaleY);
    if (!reduced && this.fx.budget.reserve(6, 600_000, performance.now()) > 0) {
      this.sparks = this.scene.add
        .particles(0, 0, TEX.spark, {
          x: { min: this.x - 34, max: this.x + 34 },
          y: { min: GROUND_Y - 60, max: GROUND_Y - 10 },
          frequency: 240,
          lifespan: 900,
          speedY: { min: -120, max: -70 },
          speedX: { min: -16, max: 16 },
          scale: { start: 0.38, end: 0 },
          alpha: { start: 0.95, end: 0 },
          tint: [0xffd24a, 0xff7a2f, 0x7fd8ff],
          blendMode: 'ADD',
        })
        .setDepth(31);
    }
  }

  private clearAura(): void {
    this.aura?.destroy();
    this.aura = null;
    this.core?.destroy();
    this.core = null;
    this.sparks?.destroy();
    this.sparks = null;
  }

  private syncDrops(on: boolean): void {
    if (on && this.drops.length === 0) {
      for (let i = 0; i < 2; i += 1) {
        const d = this.scene.add
          .image(i === 0 ? -24 : 24, -6, TEX.drop)
          .setTint(0xbfeaff)
          .setScale(0.5)
          .setAlpha(0.95);
        this.rig.headG.add(d);
        this.drops.push(d);
      }
    } else if (!on && this.drops.length > 0) {
      for (const d of this.drops) d.destroy();
      this.drops = [];
    }
  }

  private unshiver(): void {
    if (!this.shivering) return;
    this.shivering = false;
    this.rig.robe.x = 0;
    this.rig.headG.x = 0;
  }

  private buildCloud(reduced: boolean): void {
    const g = this.scene.add.graphics();
    const p = new Pen(g);
    p.fill(0x39405a, 0.95)
      .circle(-16, 0, 13)
      .circle(0, -7, 17)
      .circle(17, 0, 13)
      .rrect(-28, 0, 56, 11, 5);
    p.fill(0x586180, 0.9).circle(-4, -10, 8);
    const c = this.scene.add.container(this.rig.root.x, GROUND_Y - 150, [g]).setDepth(30);
    this.cloud = c;
    if (!reduced && this.fx.budget.reserve(4, 600_000, performance.now()) > 0) {
      this.rain = this.scene.add
        .particles(0, 0, TEX.drop, {
          x: { min: c.x - 20, max: c.x + 20 },
          y: c.y + 10,
          frequency: 170,
          lifespan: 520,
          speedY: { min: 150, max: 190 },
          scale: { start: 0.32, end: 0.2 },
          alpha: { start: 0.85, end: 0 },
          tint: 0x7fc8ff,
        })
        .setDepth(30);
    }
  }

  private clearCloud(): void {
    this.cloud?.destroy();
    this.cloud = null;
    this.rain?.destroy();
    this.rain = null;
  }

  // ------------------------------------------------------------------ per frame

  update(timeMs: number, animate: boolean, opts: { fidget: boolean; waitMs: number | null }): void {
    if (this.aura) {
      const look = overdriveAura(timeMs, animate);
      this.aura.setTint(look.tint).setAlpha(look.alpha).setScale(look.scaleX, look.scaleY);
      this.core?.setAlpha(animate ? 0.22 + look.alpha * 0.2 : 0.3);
    }
    const t = timeMs / 1000;
    if (this.drops.length > 0) {
      this.drops.forEach((d, i) => {
        if (!animate) {
          d.setY(-4).setAlpha(0.9);
          return;
        }
        const k = ((timeMs + i * 520) % 1100) / 1100;
        d.setY(-14 + k * 40).setAlpha(k < 0.8 ? 0.95 : (1 - k) * 4.5);
      });
    }
    if (this.state.mood.shiver && animate) {
      this.shivering = true;
      const j = Math.sin(t * 62) * 1.7;
      this.rig.robe.x = j;
      this.rig.headG.x = -j * 0.7;
    } else {
      this.unshiver();
    }
    if (this.state.victor && animate && !this.state.defeated) {
      this.rig.fx.y = -Math.abs(Math.sin(t * 3.4)) * 9;
    }
    if (this.stars.length > 0) this.updateStars(timeMs);
    if (!animate) return;
    if (opts.fidget) {
      if (this.nextQuirkAt === 0) this.nextQuirkAt = timeMs + nextQuirkDelayMs(this.seed);
      if (timeMs >= this.nextQuirkAt) {
        this.quirkSeq += 1;
        this.nextQuirkAt = timeMs + nextQuirkDelayMs(this.seed + this.quirkSeq * 31);
        this.playQuirk(this.quirk);
      }
    }
    const imp = opts.waitMs === null ? null : impatientCue(opts.waitMs);
    if (imp && imp.cycle !== this.lastCycle) {
      this.lastCycle = imp.cycle;
      if (imp.cue === 'foot_tap') this.footTap();
      else this.yawn(timeMs);
      this.nextQuirkAt = Math.max(this.nextQuirkAt, timeMs + 3000);
    } else if (!imp) {
      this.lastCycle = -1;
    }
  }

  // ------------------------------------------------------------------ idle quirks

  private playQuirk(id: IdleQuirkId): void {
    const { scene, fx, rig } = this;
    const orb = orbWorldPoint(rig);
    switch (id) {
      case 'wand_twirl':
        scene.tweens.add({
          targets: rig.staffG,
          angle: 360,
          duration: 650,
          ease: 'Cubic.easeInOut',
        });
        scene.tweens.add({
          targets: rig.armFrontPose,
          angle: -35,
          duration: 300,
          yoyo: true,
          ease: 'Quad.easeOut',
        });
        scene.time.delayedCall(650, () => {
          rig.staffG.setAngle(0);
          const o = orbWorldPoint(rig);
          fx.burst(o.x, o.y, {
            tex: TEX.spark,
            tint: [0xff9a3d, 0xffe14d],
            count: 8,
            speed: [30, 110],
            life: 420,
            scale: [0.5, 0],
          });
        });
        break;
      case 'snowflake_puff':
        scene.tweens.add({ targets: rig.headG, angle: -6, duration: 220, yoyo: true });
        fx.burst(orb.x, orb.y, {
          tint: [0xffffff, 0xbfeaff],
          count: 8,
          speed: [14, 60],
          life: 900,
          scale: [0.7, 0],
          gravity: -22,
          angle: [-150, -30],
        });
        fx.float(orb.x, orb.y - 18, '❄', { color: '#bfeaff', size: 22, depth: 44 });
        break;
      case 'crackle_zap': {
        scene.tweens.add({ targets: rig.hat, angle: 12, duration: 70, yoyo: true, repeat: 2 });
        scene.tweens.add({
          targets: rig.orbGlow,
          scale: 2.6,
          duration: 120,
          yoyo: true,
          repeat: 1,
        });
        const g = scene.add.graphics().setDepth(44);
        for (let k = 0; k < 3; k += 1) {
          const a = (k / 3) * Math.PI * 2 + this.quirkSeq;
          let px = orb.x;
          let py = orb.y;
          g.lineStyle(3, k === 0 ? 0xffffff : 0xffe94d, 1)
            .beginPath()
            .moveTo(px, py);
          for (let j = 1; j <= 3; j += 1) {
            px = orb.x + Math.cos(a) * j * 15 + Math.sin(j * 7 + k) * 5;
            py = orb.y + Math.sin(a) * j * 15 + Math.cos(j * 5 + k) * 5;
            g.lineTo(px, py);
          }
          g.strokePath();
        }
        scene.tweens.add({
          targets: g,
          alpha: 0,
          duration: 260,
          onComplete: () => {
            g.destroy();
          },
        });
        break;
      }
      case 'skull_puff':
        fx.burst(orb.x, orb.y, {
          tint: [0x8fffa0, 0xb9ffcf],
          count: 9,
          speed: [14, 60],
          life: [800, 1100],
          scale: [0.8, 0],
          gravity: -35,
          angle: [-140, -40],
        });
        fx.float(orb.x, orb.y - 20, '💀', { color: '#d9ffe3', size: 24, depth: 44 });
        break;
      case 'pebble_stomp': {
        scene.tweens.add({
          targets: rig.fx,
          y: -12,
          duration: 130,
          yoyo: true,
          ease: 'Quad.easeOut',
        });
        scene.time.delayedCall(260, () => {
          fx.ring(this.x, GROUND_Y + 4, 0xb98b4e, 1.1, 360, { squash: 0.25, depth: 9 });
          fx.burst(this.x, GROUND_Y, {
            tint: [0xb98b4e, 0x8a6030],
            count: 7,
            speed: [40, 130],
            life: 520,
            scale: [0.8, 0.2],
            gravity: 320,
            angle: [-150, -30],
            blend: 'NORMAL',
          });
        });
        break;
      }
      case 'smoke_blink': {
        scene.tweens.add({ targets: rig.root, alpha: 0.12, duration: 160, yoyo: true, hold: 120 });
        scene.tweens.add({
          targets: rig.fx,
          x: -this.dir * -20,
          duration: 160,
          yoyo: true,
          hold: 120,
        });
        fx.burst(this.x, GROUND_Y - 80, {
          tint: [0x4a2a6a, 0x8d5cff],
          count: 10,
          speed: [20, 80],
          life: 700,
          scale: [0.9, 2],
          alpha: [0.5, 0],
          blend: 'NORMAL',
        });
        break;
      }
    }
  }

  // ------------------------------------------------------------------ impatience

  private footTap(): void {
    const { scene, fx, rig } = this;
    scene.tweens.add({
      targets: rig.robe,
      y: -3,
      duration: 110,
      yoyo: true,
      repeat: 3,
      onComplete: () => {
        rig.robe.setY(0);
      },
    });
    for (let i = 0; i < 3; i += 1)
      scene.time.delayedCall(i * 230 + 100, () => {
        fx.ring(this.x + this.dir * 34, GROUND_Y + 5, 0xffffff, 0.45, 260, {
          squash: 0.3,
          depth: 9,
          alpha: 0.5,
        });
      });
  }

  private yawn(timeMs: number): void {
    const { scene, fx, rig } = this;
    rig.blinkUntil = timeMs + 1100;
    scene.tweens.add({ targets: rig.headG, angle: -8, duration: 450, yoyo: true, hold: 220 });
    fx.float(this.x, GROUND_Y - 150, 'yaaawn', { color: '#cfe4ff', size: 20, depth: 44 });
  }

  // ------------------------------------------------------------------ one-shot reactions

  react(cue: SoulCue, reduced: boolean): void {
    const { scene, fx, rig } = this;
    const top = GROUND_Y - 150;
    switch (cue) {
      case 'smug': {
        const line = smugLine(this.smugCount);
        this.smugCount += 1;
        fx.float(this.x - this.dir * 36, top - 26, line, {
          color: '#ffd24a',
          size: 34,
          still: reduced,
          holdMs: 600,
          depth: 62,
        });
        if (reduced) return;
        scene.tweens.add({
          targets: rig.fx,
          y: -16,
          duration: 150,
          yoyo: true,
          repeat: 1,
          ease: 'Quad.easeOut',
          onComplete: () => {
            rig.fx.setY(0);
          },
        });
        scene.tweens.add({
          targets: rig.headG,
          angle: this.dir * -7,
          duration: 160,
          yoyo: true,
          hold: 200,
        });
        break;
      }
      case 'heavy': {
        if (reduced) {
          fx.float(this.x, top, '💫', {
            color: '#ffe14d',
            size: 30,
            still: true,
            holdMs: 700,
            depth: 62,
          });
          return;
        }
        fx.float(this.x, top - 8, '!?', { color: '#ffe14d', size: 38, depth: 62 });
        scene.tweens.add({ targets: rig.headG, scale: 1.16, duration: 110, yoyo: true, hold: 260 });
        scene.tweens.add({
          targets: rig.eyesOpen,
          scale: 1.45,
          duration: 90,
          yoyo: true,
          hold: 520,
        });
        this.spawnStars(scene.time.now);
        break;
      }
      case 'overdrive': {
        fx.float(this.x, top, 'OVERDRIVE!', {
          color: '#ff8a3d',
          stroke: '#3a1000',
          size: 30,
          still: reduced,
          depth: 62,
        });
        if (reduced) return;
        fx.ring(this.x, GROUND_Y - 80, 0xff8a3d, 2.6, 560, { depth: 40 });
        fx.burst(this.x, GROUND_Y - 80, {
          tex: TEX.spark,
          tint: [0xffd24a, 0xff7a2f, 0x7fd8ff],
          count: 14,
          speed: [70, 220],
          life: 600,
          scale: [0.7, 0],
        });
        scene.tweens.add({
          targets: rig.fx,
          scaleX: 1.08,
          scaleY: 1.08,
          duration: 160,
          yoyo: true,
        });
        break;
      }
    }
  }

  private spawnStars(nowMs: number): void {
    this.clearStars();
    this.starsFrom = nowMs;
    this.starsUntil = nowMs + 1300;
    for (let i = 0; i < 3; i += 1) {
      const img = this.scene.add
        .image(this.x, GROUND_Y + HEAD_Y - 22, TEX.spark)
        .setTint(0xffe14d)
        .setScale(0.6)
        .setDepth(58);
      this.stars.push({ img });
    }
  }

  private updateStars(nowMs: number): void {
    if (nowMs >= this.starsUntil) {
      this.clearStars();
      return;
    }
    const t = nowMs - this.starsFrom;
    const fade = Math.min(1, (this.starsUntil - nowMs) / 300);
    this.stars.forEach((s, i) => {
      const p = dizzyStar(i, this.stars.length, t);
      s.img
        .setPosition(this.x + p.x, GROUND_Y + HEAD_Y - 24 + p.y)
        .setAlpha(fade * (0.6 + 0.4 * p.z))
        .setDepth(p.z > 0 ? 58 : 9)
        .setScale(0.6 + 0.2 * p.z);
    });
  }

  private clearStars(): void {
    for (const s of this.stars) s.img.destroy();
    this.stars = [];
  }

  destroy(): void {
    this.clearAura();
    this.clearCloud();
    this.clearStars();
    for (const d of this.drops) d.destroy();
    this.drops = [];
    this.unshiver();
  }
}
