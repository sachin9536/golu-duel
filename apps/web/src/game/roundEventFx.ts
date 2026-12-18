/** Phaser layer that draws the ambient effect of a round event (spec and math in roundEventSpec.ts). */
import Phaser from 'phaser';
import type { RoundEvent } from '@golu/combat-engine';
import { TEX } from './fx';
import {
  eventAmbientSpec,
  glitchBar,
  risePoint,
  swirlPoint,
  type EventAmbientSpec,
} from './roundEventSpec';

// ------------------------------------------------------------------ Phaser layer

const MOTES = 18;

export class EventAmbient {
  private spec: EventAmbientSpec | null = null;
  private objs: Phaser.GameObjects.GameObject[] = [];
  private motes: Phaser.GameObjects.Image[] = [];
  private bars: Phaser.GameObjects.Rectangle[] = [];
  private overlay: Phaser.GameObjects.Rectangle | null = null;
  private corona: Phaser.GameObjects.Image | null = null;
  private animate = true;

  constructor(private readonly scene: Phaser.Scene) {}

  setEvent(event: RoundEvent | null, animate: boolean): void {
    this.clear();
    this.animate = animate;
    this.spec = eventAmbientSpec(event);
    const s = this.spec;
    if (!s) return;
    this.overlay = this.scene.add
      .rectangle(400, 225, 1200, 700, s.overlayColor, s.overlay)
      .setDepth(47)
      .setScrollFactor(0);
    this.objs.push(this.overlay);
    if (s.kind === 'eclipse') {
      const disc = this.scene.add.circle(400, 120, 44, 0x03010c).setDepth(47).setScrollFactor(0.05);
      this.corona = this.scene.add
        .image(400, 120, TEX.ring)
        .setTint(s.color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(47)
        .setScrollFactor(0.05)
        .setScale(0.62)
        .setAlpha(0.9);
      this.objs.push(disc, this.corona);
    }
    if (s.kind === 'chaos_glitch') {
      for (let i = 0; i < 5; i += 1) {
        const r = this.scene.add
          .rectangle(400, 0, 900, 10, i % 2 ? s.color : s.accent, 0.16)
          .setDepth(47)
          .setScrollFactor(0)
          .setBlendMode(Phaser.BlendModes.ADD);
        this.bars.push(r);
        this.objs.push(r);
      }
      if (!animate) for (const b of this.bars) b.setVisible(false);
      return;
    }
    if (s.kind === 'eclipse') return;
    const n = animate ? MOTES : 6;
    for (let i = 0; i < n; i += 1) {
      const img = this.scene.add
        .image(0, 0, i % 3 === 0 ? TEX.spark : TEX.dot)
        .setTint(i % 3 === 0 ? s.accent : s.color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(46)
        .setScale(s.kind === 'healing_motes' ? 0.22 : 0.3);
      this.motes.push(img);
      this.objs.push(img);
    }
    this.update(0);
  }

  update(timeMs: number): void {
    const s = this.spec;
    if (!s) return;
    const t = this.animate ? timeMs / 1000 : 0;
    const n = this.motes.length;
    this.motes.forEach((m, i) => {
      if (s.kind === 'mana_swirl') {
        const p = swirlPoint(i, n, t);
        m.setPosition(p.x, p.y).setAlpha(0.8);
      } else if (s.kind === 'healing_motes') {
        const p = risePoint(i, t);
        m.setPosition(p.x, p.y).setAlpha(this.animate ? p.a * 0.9 : 0.6);
      } else {
        // surge: tinted embers drifting up from the ground
        const k = (((t * 0.11 + i * 0.173) % 1) + 1) % 1;
        m.setPosition(60 + ((i * 97) % 680) + Math.sin(t + i) * 14, 420 - k * 340).setAlpha(
          this.animate ? Math.sin(k * Math.PI) * 0.85 : 0.5,
        );
      }
    });
    if (this.overlay && this.animate) {
      if (s.kind === 'surge' || s.kind === 'mana_swirl')
        this.overlay.setAlpha(s.overlay * (0.75 + 0.25 * Math.sin(t * 2.2)));
      if (s.kind === 'chaos_glitch')
        this.overlay.setAlpha(s.overlay * (Math.sin(t * 40) > 0.6 ? 1.8 : 1));
    }
    if (this.corona && this.animate) this.corona.setAlpha(0.75 + 0.2 * Math.sin(t * 1.8));
    this.bars.forEach((b, i) => {
      const g = glitchBar(i, t);
      b.setVisible(this.animate && g.on)
        .setPosition(400 + g.dx, g.y)
        .setSize(900, g.h);
    });
  }

  private clear(): void {
    for (const o of this.objs) o.destroy();
    this.objs = [];
    this.motes = [];
    this.bars = [];
    this.overlay = null;
    this.corona = null;
  }

  destroy(): void {
    this.clear();
    this.spec = null;
  }
}
