/**
 * ArenaScene: the Phaser arena. It only maps visual steps (from choreography.ts) and authoritative
 * snapshots to pictures; every number it shows comes from server events.
 */
import Phaser from 'phaser';
import type { ActionId, CharacterId, StatusId } from '@golu/combat-engine';
import {
  ACTION_DISPLAY,
  CHARACTER_DISPLAY,
  HAZARD_DISPLAY,
  PASSIVE_DISPLAY,
  STATUS_DISPLAY,
  type CatSkin,
  type MatchView,
} from '@golu/shared';
import type { SfxId } from '../audio/sfx';
import { ARENA_H, ARENA_W, ArenaBackdrop, GROUND_Y } from './backdrop';
import { arenaIntroCard } from './arenaThemes';
import {
  buildCat,
  destroyCat,
  playCatReaction,
  setCatPowered,
  updateCat,
  type CatRig,
} from './catArt';
import { catCuesForStep, type CatReaction } from './catReactions';
import { CatBubbles, clawStrokes, petHearts } from './catFx';
import { SpeechGate, speechCuesForStep, type SpeechTrigger } from './catSpeech';
import {
  barrierPoint,
  overshootPoint,
  pawEndPose,
  pawPose,
  pawTiming,
  phaseAt,
  returnPose,
  type PawGeom,
  type PawPose,
  type SlashOutcome,
} from './pawSlashSpec';
import { SoulLayer } from './soulFx';
import { IDLE_QUIRKS, canFidget, isWaiting, moodOf, soulCuesForStep } from './soulSpec';
import {
  decoyEffect,
  eventEffect,
  fakeUltimateEffect,
  passiveEffect,
  predictionEffect,
  reflectEffect,
} from './extraFx';
import { HazardOmen, comboEffect, hazardTriggerEffect, hazardWarningEffect } from './hazardFx';
import { comboVisual, heartbeatScale } from './hazardSpec';
import { EventAmbient } from './roundEventFx';
import { eventBanner, eventKey } from './roundEventSpec';
import { playUltimate } from './ultimateFx';
import { buildSpellCard } from './cardArt';
import {
  other,
  passiveLabel,
  type PlanItem,
  type ResolutionPlan,
  type Side,
  type VisualStep,
} from './choreography';
import { DISPLAY_FONT, Fx, TEX, ensureFxTextures } from './fx';
import {
  TimeBudget,
  getSafeBand,
  hex,
  hitStopMs,
  punchZoom,
  shakeDurationMs,
  shakeIntensity,
} from './fxMath';
import { BASE_POSITIONS, CAT_OFFSET, fitScale } from './stageFrame';
import { modelFromView, type ArenaModel, type ArenaSideModel } from './model';
import { Pen, type Pt } from './pen';
import {
  type ArenaCtx,
  type BannerStyle,
  type Point,
  bankaCharge,
  bankaImpact,
  burnEffect,
  coinsEffect,
  flyProjectile,
  healEffect,
  shatterRune,
} from './spellFx';
import {
  ORB_REST,
  buildWizard,
  orbWorldPoint,
  tintWizard,
  updateWizardIdle,
  type WizardRig,
} from './wizardArt';

export { ARENA_H, ARENA_W };
const BODY_DY = 85;
const REDUCED_BUDGET_MS = 1400;
const CAT_SCALE = 0.9;

const TINT_KO = 0x77778a;
const TINT_FROZEN = 0xa8e4ff;
const TINT_SOAKED = 0xbcd8ff;
const TINT_CURSED = 0xd9c0ff;

function dirOf(side: Side): 1 | -1 {
  return side === 'left' ? 1 : -1;
}

interface StatusVisual {
  reducedBuilt: boolean;
  destroy: () => void;
  update?: (timeMs: number) => void;
}

interface ShieldNode {
  c: Phaser.GameObjects.Container;
  cracks: Phaser.GameObjects.Graphics;
  golden: boolean;
  r: number;
  color: number;
  crackCount: number;
}

interface SideNode {
  characterId: CharacterId;
  rig: WizardRig;
  shield: ShieldNode | null;
  cat: CatRig;
  soul: SoulLayer;
  statuses: Map<StatusId, StatusVisual>;
  ko: boolean;
}

function hexPoints(r: number, rot = -Math.PI / 2): Pt[] {
  return [0, 1, 2, 3, 4, 5].map((i): Pt => [
    Math.cos(rot + (i * Math.PI) / 3) * r,
    Math.sin(rot + (i * Math.PI) / 3) * r,
  ]);
}

export class ArenaScene extends Phaser.Scene {
  private readonly nodes: Partial<Record<Side, SideNode>> = {};
  private reduced = false;
  private model: ArenaModel | null = null;
  private fx!: Fx;
  private backdrop!: ArenaBackdrop;
  private dimRect!: Phaser.GameObjects.Rectangle;
  private vignetteImg!: Phaser.GameObjects.Image;
  private readonly runes = new Map<Side, Phaser.GameObjects.Container>();
  private bannerRound = 0;
  private eventAmbient!: EventAmbient;
  private hazardOmen!: HazardOmen;
  private tall = false;
  private pendingTall: boolean | null = null;
  private bannerQueue: Promise<void> = Promise.resolve();
  private bannersPending = 0;
  private ambientKey = '';
  private introShown = false;
  private announcedEvent = '';
  private resolving = false;
  private dead = false;
  private bubbles!: CatBubbles;
  private readonly speech = new SpeechGate();
  private readonly catTasks = new Set<Promise<void>>();
  private planningKey = '';
  private planningSince = 0;
  private nextChatterAt = 0;
  private chatterSide: Side = 'left';
  private lastPurrSfx = 0;
  private readonly pending = new Set<() => void>();
  private readonly realTimers = new Set<ReturnType<typeof setTimeout>>();
  private ctx!: ArenaCtx;
  private readonly onReady: () => void;
  private readonly onSfx: (id: SfxId) => void;

  constructor(onReady: () => void, onSfx: (id: SfxId) => void = () => undefined) {
    super('arena');
    this.onReady = onReady;
    this.onSfx = onSfx;
  }

  create(): void {
    ensureFxTextures(this);
    this.backdrop = new ArenaBackdrop(this);
    this.eventAmbient = new EventAmbient(this);
    this.hazardOmen = new HazardOmen(this);
    if (this.pendingTall !== null) this.applyLayout(this.pendingTall);
    this.fx = new Fx(this);
    this.bubbles = new CatBubbles(this);
    this.dimRect = this.add
      .rectangle(ARENA_W / 2, ARENA_H / 2, 1200, 700, 0x05020f, 1)
      .setAlpha(0)
      .setDepth(50)
      .setScrollFactor(0);
    this.vignetteImg = this.add
      .image(ARENA_W / 2, ARENA_H / 2, TEX.vignette)
      .setDisplaySize(ARENA_W * 1.5, ARENA_H * 1.5)
      .setAlpha(0)
      .setDepth(51)
      .setScrollFactor(0);
    this.ctx = this.makeCtx();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanup();
    });
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.cleanup();
    });
    this.onReady();
  }

  override update(time: number): void {
    const animate = !this.reduced;
    this.backdrop.update(time, animate);
    this.eventAmbient.update(time);
    this.hazardOmen.update(time);
    const phase = this.model?.phase ?? '';
    const fidgeting = this.model !== null && !this.dead;
    for (const side of ['left', 'right'] as const) {
      const node = this.nodes[side];
      if (!node) continue;
      updateWizardIdle(node.rig, time, animate && !node.ko);
      updateCat(node.cat, time, animate);
      const waiting =
        fidgeting && this.model && isWaiting(phase, this.resolving, this.model[side].locked);
      node.soul.update(time, animate, {
        fidget: canFidget(phase, this.resolving, node.ko),
        waitMs: waiting ? time - this.planningSince : null,
      });
      for (const s of node.statuses.values()) s.update?.(time);
      if (node.shield && animate) {
        const pulse = 1 + Math.sin(time / 420) * 0.015;
        node.shield.c.setScale(pulse);
      }
    }
    this.bubbles.follow();
    if (this.model && phase === 'planning' && !this.resolving) {
      if (this.nextChatterAt === 0) this.nextChatterAt = time + 30_000;
      if (time >= this.nextChatterAt) {
        this.nextChatterAt = time + 45_000 + ((time / 7) % 30_000);
        this.chatterSide = other(this.chatterSide);
        this.say(this.chatterSide, 'idle');
      }
    }
  }

  // ---------------------------------------------------------------- public API

  setReduced(reduced: boolean): void {
    if (this.reduced === reduced) return;
    this.reduced = reduced;
    if (!this.model) return;
    for (const side of ['left', 'right'] as const) {
      const node = this.nodes[side];
      if (!node) continue;
      this.rebuildStatuses(side, node, this.model[side].statuses);
      this.syncSoul(node, this.model[side]);
    }
    this.eventAmbient.setEvent(this.model.roundEvent, !reduced);
    this.hazardOmen.setOmen(this.omenFor(this.model), !reduced);
  }

  setSnapshot(view: MatchView): void {
    if (this.dead) return;
    const model = modelFromView(view);
    if (!model) return;
    if (model.arenaId) this.backdrop.setArena(model.arenaId);
    this.applyModel(model);
    const key = eventKey(model.roundEvent);
    if (key !== this.ambientKey) {
      this.ambientKey = key;
      this.eventAmbient.setEvent(model.roundEvent, !this.reduced);
    }
    this.hazardOmen.setOmen(this.omenFor(model), !this.reduced);
    if (model.phase === 'planning' && !this.resolving) {
      const key = String(model.round);
      if (key !== this.planningKey) {
        this.planningKey = key;
        this.planningSince = this.time.now;
      }
    } else if (model.phase !== 'planning') {
      this.planningKey = '';
    }
    if (model.phase === 'planning' && model.round !== this.bannerRound && !this.resolving) {
      this.bannerRound = model.round;
      void this.roundSequence(model);
    }
  }

  private omenFor(model: ArenaModel): ArenaModel['hazardWarning'] {
    return model.phase === 'planning' ? model.hazardWarning : null;
  }

  /** Portrait stands the wizards closer (and the cats between them) so they can be drawn larger. */
  setLayout(tall: boolean): void {
    if (this.dead) return;
    if (this.resolving || !(this.backdrop as ArenaBackdrop | undefined)) {
      this.pendingTall = tall;
      return;
    }
    this.applyLayout(tall);
  }

  private bx(side: Side): number {
    return BASE_POSITIONS[this.tall ? 'tall' : 'wide'][side];
  }

  private applyLayout(tall: boolean): void {
    this.pendingTall = null;
    if (tall === this.tall) return;
    this.tall = tall;
    const l = BASE_POSITIONS[tall ? 'tall' : 'wide'];
    this.backdrop.setPlatformX(l.left, l.right);
    for (const side of ['left', 'right'] as const) {
      const node = this.nodes[side];
      if (!node) continue;
      this.destroyNode(node);
      Reflect.deleteProperty(this.nodes, side);
    }
    if (this.model) this.applyModel(this.model);
  }

  async runPlan(plan: ResolutionPlan): Promise<void> {
    if (this.dead) return;
    this.resolving = true;
    const groups = new Map<number, PlanItem[]>();
    for (const item of plan.items) {
      const g = groups.get(item.startMs);
      if (g) g.push(item);
      else groups.set(item.startMs, [item]);
    }
    const starts = [...groups.keys()].sort((a, b) => a - b);
    const budget = new TimeBudget(REDUCED_BUDGET_MS);
    try {
      for (const start of starts) {
        if (this.isDead()) return;
        const items = groups.get(start) ?? [];
        if (this.reduced) {
          for (const it of items) this.runReduced(it.step, budget);
          await this.wait(budget.take(120));
        } else {
          await Promise.all(items.map((it) => this.runStep(it)));
        }
      }
      await this.settle();
    } finally {
      this.resolving = false;
      if (this.pendingTall !== null) this.applyLayout(this.pendingTall);
    }
  }

  // ---------------------------------------------------------------- lifecycle helpers

  private isDead(): boolean {
    return this.dead;
  }

  private cleanup(): void {
    if (this.dead) return;
    this.dead = true;
    for (const t of this.realTimers) clearTimeout(t);
    this.realTimers.clear();
    this.eventAmbient.destroy();
    this.hazardOmen.destroy();
    this.fx.destroy();
    for (const resolve of [...this.pending]) resolve();
    this.pending.clear();
  }

  private tw(config: Phaser.Types.Tweens.TweenBuilderConfig): Promise<void> {
    return new Promise((resolve) => {
      if (this.dead) {
        resolve();
        return;
      }
      const done = (): void => {
        this.pending.delete(done);
        resolve();
      };
      this.pending.add(done);
      this.tweens.add({ ...config, onComplete: done });
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      if (this.dead || ms <= 0) {
        resolve();
        return;
      }
      const done = (): void => {
        this.pending.delete(done);
        resolve();
      };
      this.pending.add(done);
      this.time.delayedCall(ms, done);
    });
  }

  /** Wall-clock wait (not affected by hit-stop / slow-motion time scaling). */
  private realWait(ms: number): Promise<void> {
    return new Promise((resolve) => {
      if (this.dead) {
        resolve();
        return;
      }
      const done = (): void => {
        this.pending.delete(done);
        resolve();
      };
      this.pending.add(done);
      const timer = setTimeout(() => {
        this.realTimers.delete(timer);
        done();
      }, ms);
      this.realTimers.add(timer);
    });
  }

  private setTimeScale(scale: number): void {
    this.tweens.timeScale = scale;
    this.time.timeScale = scale;
  }

  private async hitStop(ms: number): Promise<void> {
    if (this.reduced || ms <= 0) return;
    this.setTimeScale(0.001);
    await this.realWait(ms);
    this.setTimeScale(1);
  }

  private slowMo(scale: number, realMs: number): void {
    if (this.reduced) return;
    this.setTimeScale(scale);
    void this.realWait(realMs).then(() => {
      this.setTimeScale(1);
    });
  }

  private async settle(): Promise<void> {
    this.setTimeScale(1);
    while (this.catTasks.size > 0) await Promise.all([...this.catTasks]);
    const cam = this.cameras.main;
    if (!this.reduced && (Math.abs(cam.zoom - 1) > 0.001 || this.dimRect.alpha > 0)) {
      await this.resetCamera(260);
    } else {
      cam.setZoom(1).centerOn(ARENA_W / 2, ARENA_H / 2);
    }
    this.dim(0, this.reduced ? 120 : 300);
    this.vignette(0, 300);
    this.liftCaster(null);
    for (const [, rune] of this.runes) rune.destroy();
    this.runes.clear();
  }

  // ---------------------------------------------------------------- effect context

  private makeCtx(): ArenaCtx {
    return {
      scene: this,
      fx: this.fx,
      runes: this.runes,
      tw: (c) => this.tw(c),
      wait: (ms) => this.wait(ms),
      orb: (side) => this.orbPoint(side),
      body: (side) => this.bodyPoint(side),
      baseX: (side) => this.bx(side),
      groundY: GROUND_Y,
      runePoint: (counter, incoming) => ({
        x: this.bx(counter) + (this.bx(incoming) - this.bx(counter)) * 0.3,
        y: GROUND_Y - BODY_DY - 5,
      }),
      shake: (ms, intensity) => {
        if (!this.reduced) this.cameras.main.shake(ms, intensity);
      },
      slowMo: (scale, ms) => {
        this.slowMo(scale, ms);
      },
      focus: (p, zoom, ms) => this.focusCamera(p, zoom, ms),
      resetCamera: (ms) => this.resetCamera(ms),
      dim: (a, ms) => {
        this.dim(a, ms);
      },
      vignette: (a, ms) => {
        this.vignette(a, ms);
      },
      liftCaster: (side) => {
        this.liftCaster(side);
      },
      banner: (text, style) => this.banner(text, style),
      pose: (side, name) => {
        this.bankaPose(side, name);
      },
      clone: (side, tint, alpha) => this.cloneWizard(side, tint, alpha),
      casterBody: (side) => this.nodes[side]?.rig.fx ?? null,
    };
  }

  private orbPoint(side: Side): Point {
    const node = this.nodes[side];
    if (node) return orbWorldPoint(node.rig);
    return { x: this.bx(side) + ORB_REST.x * dirOf(side), y: GROUND_Y + ORB_REST.y };
  }

  private bodyPoint(side: Side): Point {
    return { x: this.bx(side), y: GROUND_Y - BODY_DY };
  }

  private dim(alpha: number, ms: number): void {
    this.tweens.add({ targets: this.dimRect, alpha, duration: ms });
  }

  private vignette(alpha: number, ms: number): void {
    this.tweens.add({ targets: this.vignetteImg, alpha, duration: ms });
  }

  private liftCaster(side: Side | null): void {
    for (const s of ['left', 'right'] as const) {
      this.nodes[s]?.rig.root.setDepth(s === side ? 52 : 10);
    }
  }

  private focusCamera(p: Point, zoom: number, ms: number): Promise<void> {
    if (this.reduced) return Promise.resolve();
    const cam = this.cameras.main;
    const proxy = { z: cam.zoom, x: cam.midPoint.x, y: cam.midPoint.y };
    return this.tw({
      targets: proxy,
      z: zoom,
      x: p.x,
      y: p.y,
      duration: ms,
      ease: 'Cubic.easeInOut',
      onUpdate: () => {
        cam.setZoom(proxy.z);
        cam.centerOn(proxy.x, proxy.y);
      },
    });
  }

  private resetCamera(ms: number): Promise<void> {
    const cam = this.cameras.main;
    if (this.reduced) {
      cam.setZoom(1).centerOn(ARENA_W / 2, ARENA_H / 2);
      return Promise.resolve();
    }
    return this.focusCamera({ x: ARENA_W / 2, y: ARENA_H / 2 }, 1, ms);
  }

  private punch(amount: number): void {
    if (this.reduced || amount <= 0) return;
    const cam = this.cameras.main;
    if (cam.zoom > 1.01) return;
    this.tweens.add({
      targets: cam,
      zoom: 1 + amount,
      duration: 70,
      yoyo: true,
      ease: 'Quad.easeOut',
    });
  }

  // ---------------------------------------------------------------- banners

  /**
   * Single banner queue: one banner on screen at a time, in order. Side remarks flagged
   * `transient` are dropped instead of piling up behind another banner.
   */
  private banner(text: string, style: BannerStyle = {}): Promise<void> {
    if (this.dead) return Promise.resolve();
    if (style.transient && this.bannersPending > 0) return Promise.resolve();
    this.bannersPending += 1;
    const run = this.bannerQueue.then(() => this.showBanner(text, style));
    const done = run.finally(() => {
      this.bannersPending -= 1;
    });
    this.bannerQueue = done.catch(() => undefined);
    return done;
  }

  private showBanner(text: string, style: BannerStyle): Promise<void> {
    if (this.dead) return Promise.resolve();
    const size = style.size ?? 46;
    const y = style.y ?? 120;
    const hold = Math.min(900, Math.round((style.holdMs ?? 650) * 0.7));
    const band = this.add.graphics();
    const bp = new Pen(band);
    const h = size * 1.55;
    bp.fill(0x0b0620, 0.62).rect(-520, -h / 2, 1040, h);
    bp.fill(0xffd24a, 0.9)
      .rect(-520, -h / 2, 1040, 3)
      .rect(-520, h / 2 - 3, 1040, 3);
    const label = this.add
      .text(0, 0, text, {
        fontFamily: DISPLAY_FONT,
        fontSize: `${size}px`,
        color: style.color ?? '#fff3b0',
        stroke: style.stroke ?? '#3a1a00',
        strokeThickness: Math.round(size / 5),
        shadow: { offsetX: 0, offsetY: 5, color: '#000000', blur: 0, fill: true, stroke: true },
      })
      .setOrigin(0.5);
    // Never wider than what is on screen (portrait shows a narrow slice of the world).
    const fit = fitScale(label.width, getSafeBand());
    const bandCx = (getSafeBand().min + getSafeBand().max) / 2;
    const c = this.add.container(bandCx, y, [band, label]).setDepth(85).setScrollFactor(0);
    const finish = (): void => {
      c.destroy();
    };
    if (this.reduced) {
      label.setScale(fit);
      c.setAlpha(0);
      return this.tw({
        targets: c,
        alpha: 1,
        duration: 120,
        yoyo: true,
        hold: Math.min(hold, 450),
      }).then(finish);
    }
    band.setScale(1, 0.05);
    label.setScale(2.8 * fit).setAlpha(0);
    this.tweens.add({ targets: band, scaleY: 1, duration: 130, ease: 'Back.easeOut' });
    this.tweens.add({ targets: label, scale: fit, alpha: 1, duration: 200, ease: 'Expo.easeOut' });
    return this.wait(200 + hold)
      .then(() => this.tw({ targets: c, alpha: 0, y: y - 14, duration: 200 }))
      .then(finish);
  }

  private async roundSequence(model: ArenaModel): Promise<void> {
    if (!this.introShown && model.round === 1 && model.arenaId) {
      this.introShown = true;
      await this.arenaCard(model.arenaId);
    }
    if (this.dead) return;
    await this.roundIntro(model.round);
    const ev = model.roundEvent;
    const announce = `${String(model.round)}:${eventKey(ev)}`;
    if (ev && !this.isDead() && this.announcedEvent !== announce) {
      this.announcedEvent = announce;
      await this.eventBannerShow(ev);
    }
  }

  /** "VOLCANIC CRATER" title card with the arena modifier line. */
  private async arenaCard(arenaId: NonNullable<ArenaModel['arenaId']>): Promise<void> {
    const card = arenaIntroCard(arenaId);
    this.onSfx('banner');
    const band = this.add.graphics();
    const bp = new Pen(band);
    bp.fill(0x0b0620, 0.7).rect(-520, -70, 1040, 140);
    bp.fill(hex(card.color), 0.95).rect(-520, -70, 1040, 4).rect(-520, 66, 1040, 4);
    const title = this.add
      .text(0, -18, `${card.glyph}  ${card.title}`, {
        fontFamily: DISPLAY_FONT,
        fontSize: '46px',
        color: card.color,
        stroke: '#10061f',
        strokeThickness: 10,
        shadow: { offsetX: 0, offsetY: 5, color: '#000000', blur: 0, fill: true, stroke: true },
      })
      .setOrigin(0.5);
    const sub = this.add
      .text(0, 36, card.subtitle, {
        fontFamily: DISPLAY_FONT,
        fontSize: '21px',
        color: '#fff3d0',
        stroke: '#10061f',
        strokeThickness: 5,
      })
      .setOrigin(0.5);
    const c = this.add
      .container(ARENA_W / 2, GROUND_Y + 10, [band, title, sub])
      .setDepth(86)
      .setScrollFactor(0);
    if (this.reduced) {
      c.setAlpha(0);
      await this.tw({ targets: c, alpha: 1, duration: 150, yoyo: true, hold: 700 });
      c.destroy();
      return;
    }
    band.setScale(1, 0.05);
    title.setScale(2.4).setAlpha(0);
    sub.setAlpha(0);
    this.tweens.add({ targets: band, scaleY: 1, duration: 200, ease: 'Back.easeOut' });
    this.tweens.add({ targets: title, scale: 1, alpha: 1, duration: 320, ease: 'Expo.easeOut' });
    this.tweens.add({ targets: sub, alpha: 1, duration: 300, delay: 320 });
    await this.wait(1400);
    await this.tw({ targets: c, alpha: 0, y: 80, duration: 250 });
    c.destroy();
  }

  /** Big round-event banner with its icon (and the one-line rule underneath). */
  private async eventBannerShow(event: NonNullable<ArenaModel['roundEvent']>): Promise<void> {
    const b = eventBanner(event);
    this.onSfx(b.sfx);
    const icon = this.add
      .text(ARENA_W / 2, 90, b.glyph, { fontSize: '44px' })
      .setOrigin(0.5)
      .setDepth(87)
      .setScrollFactor(0);
    const sub = this.add
      .text(ARENA_W / 2, 236, b.description, {
        fontFamily: DISPLAY_FONT,
        fontSize: '20px',
        color: '#ffffff',
        stroke: '#10061f',
        strokeThickness: 5,
        align: 'center',
        wordWrap: { width: 520 },
      })
      .setOrigin(0.5)
      .setDepth(87)
      .setScrollFactor(0);
    if (this.reduced) {
      icon.setAlpha(0);
      sub.setAlpha(0);
      void this.tw({ targets: [icon, sub], alpha: 1, duration: 150, yoyo: true, hold: 900 }).then(
        () => {
          icon.destroy();
          sub.destroy();
        },
      );
      await this.banner(b.title, { size: 42, color: b.color, y: 165, holdMs: 700 });
      return;
    }
    icon.setScale(0.2);
    sub.setAlpha(0);
    this.tweens.add({ targets: icon, scale: 1, duration: 360, ease: 'Back.easeOut' });
    this.tweens.add({
      targets: icon,
      angle: { from: -8, to: 8 },
      duration: 420,
      yoyo: true,
      repeat: 2,
    });
    this.tweens.add({ targets: sub, alpha: 1, duration: 300, delay: 250 });
    await this.banner(b.title, { size: 48, color: b.color, y: 165, holdMs: 1100 });
    await this.tw({ targets: [icon, sub], alpha: 0, duration: 240 });
    icon.destroy();
    sub.destroy();
  }

  private async roundIntro(round: number): Promise<void> {
    this.onSfx('round_start');
    await this.banner(`ROUND ${round}`, { size: 62, color: '#ffd24a', y: 150, holdMs: 450 });
    if (round === 1 && !this.dead) {
      this.onSfx('banner');
      await this.banner('FIGHT!', {
        size: 86,
        color: '#ff5a3d',
        stroke: '#3a0d0d',
        y: 150,
        holdMs: 420,
      });
    }
  }

  // ---------------------------------------------------------------- characters

  private applyModel(model: ArenaModel): void {
    this.model = model;
    for (const side of ['left', 'right'] as const) {
      const m = model[side];
      let node = this.nodes[side];
      if (node?.characterId !== m.characterId) {
        if (node) this.destroyNode(node);
        node = this.buildNode(side, m.characterId);
        this.nodes[side] = node;
      }
      if (node.cat.skin !== m.catSkin) {
        destroyCat(node.cat);
        node.cat = this.placeCat(side, m.catSkin);
      }
      if (!this.resolving) this.resetCat(side, node);
      this.resetPose(side, node, m);
      this.syncSoul(node, m);
      this.setShield(side, m.hasShield, m.golden, false);
      this.setBilli(side, m.billi);
      node.cat.sad = m.defeated;
      this.rebuildStatuses(side, node, m.statuses);
    }
  }

  private destroyNode(node: SideNode): void {
    this.bubbles.clear();
    node.soul.destroy();
    for (const s of node.statuses.values()) s.destroy();
    node.statuses.clear();
    node.shield?.c.destroy();
    destroyCat(node.cat);
    this.tweens.killTweensOf([node.rig.root, node.rig.fx, node.rig.armFrontPose]);
    node.rig.root.destroy();
  }

  private buildNode(side: Side, id: CharacterId): SideNode {
    const rig = buildWizard(this, id);
    rig.root.setPosition(this.bx(side), GROUND_Y).setScale(dirOf(side), 1).setDepth(10);
    this.backdrop.setPlatformColor(side, hex(CHARACTER_DISPLAY[id].color));
    return {
      characterId: id,
      rig,
      shield: null,
      cat: this.placeCat(side, this.model?.[side].catSkin ?? 'classic'),
      soul: new SoulLayer(
        this,
        this.fx,
        rig,
        this.bx(side),
        dirOf(side),
        side === 'left' ? 11 : 29,
        IDLE_QUIRKS[id].id,
      ),
      statuses: new Map(),
      ko: false,
    };
  }

  private baseTint(node: SideNode): number | null {
    if (node.ko) return TINT_KO;
    if (node.statuses.has('frozen')) return TINT_FROZEN;
    if (node.statuses.has('soaked')) return TINT_SOAKED;
    if (node.statuses.has('cursed')) return TINT_CURSED;
    return null;
  }

  private restoreTint(node: SideNode): void {
    tintWizard(node.rig, this.baseTint(node));
  }

  private resetPose(side: Side, node: SideNode, m: ArenaSideModel): void {
    const { root, fx, armFrontPose } = node.rig;
    this.tweens.killTweensOf([root, fx, armFrontPose, node.rig.staffG]);
    root.setPosition(this.bx(side), GROUND_Y).setScale(dirOf(side), 1).setAlpha(1).setAngle(0);
    fx.setPosition(0, 0).setScale(1).setAngle(0);
    armFrontPose.setAngle(0);
    node.rig.staffG.setAngle(0);
    node.ko = m.defeated;
    node.rig.headG.setAngle(0);
    if (m.defeated) this.applySlump(side, node);
    else if (m.victor) {
      armFrontPose.setAngle(-100);
      node.rig.staffG.setAngle(80);
    }
    this.restoreTint(node);
  }

  /** Dramatic defeat: knocked back, kneeling in a heap with the head hanging. */
  private applySlump(side: Side, node: SideNode): void {
    const dir = dirOf(side);
    node.rig.root
      .setAngle(dir * -26)
      .setAlpha(0.9)
      .setPosition(this.bx(side) + dir * 56, GROUND_Y + 12);
    node.rig.fx.setScale(1, 0.9);
    node.rig.headG.setAngle(34);
    node.rig.armFrontPose.setAngle(34);
    node.rig.staffG.setAngle(-30);
  }

  private syncSoul(node: SideNode, m: ArenaSideModel): void {
    node.soul.setState(
      {
        overdrive: m.overdrive,
        mood: moodOf({
          frozen: m.statuses.includes('frozen'),
          overdrive: m.overdrive,
          health: m.health,
          defeated: m.defeated,
        }),
        victor: m.victor,
        defeated: m.defeated,
      },
      this.reduced,
    );
  }

  // ---------------------------------------------------------------- cat extras

  private catHome(side: Side): { x: number; y: number } {
    return {
      x: this.bx(side) + dirOf(side) * CAT_OFFSET[this.tall ? 'tall' : 'wide'],
      y: GROUND_Y + 2,
    };
  }

  private resetCat(side: Side, node: SideNode): void {
    const h = this.catHome(side);
    const dir = dirOf(side);
    node.cat.root
      .setPosition(h.x, h.y)
      .setAngle(0)
      .setScale(dir * CAT_SCALE, CAT_SCALE)
      .setDepth(11);
  }

  /** Cat positions in world units, for the DOM tap targets. */
  getCatSpots(): Array<{ side: Side; x: number; y: number; busy: boolean }> {
    return (['left', 'right'] as const).flatMap((side) => {
      const node = this.nodes[side];
      return node
        ? [{ side, x: node.cat.root.x, y: node.cat.root.y - 30, busy: this.resolving }]
        : [];
    });
  }

  /** Cosmetic petting: purr squish, closed eyes, hearts. No gameplay effect. */
  petCat(side: Side): void {
    const node = this.nodes[side];
    if (!node || this.dead) return;
    const now = this.time.now;
    node.cat.lastActiveMs = now;
    node.cat.purrUntil = now + (this.reduced ? 1200 : 1800);
    petHearts(this.fx, node.cat, this.reduced);
    if (!this.reduced)
      this.tweens.add({
        targets: node.cat.hop,
        scaleX: 1.1,
        scaleY: 0.88,
        duration: 120,
        yoyo: true,
        repeat: 2,
        onComplete: () => {
          node.cat.hop.setScale(1);
        },
      });
    const real = performance.now();
    if (real - this.lastPurrSfx > 900) {
      this.lastPurrSfx = real;
      this.onSfx('cat_purr');
    }
    this.say(side, 'petted');
  }

  private say(side: Side, trigger: SpeechTrigger): void {
    const node = this.nodes[side];
    if (!node || this.dead) return;
    const line = this.speech.request(trigger, performance.now());
    if (line) this.bubbles.show(node.cat, line, this.reduced);
  }

  /** Cat remarks and wizard comic reactions prompted by a step (both motion and Calm modes). */
  private personality(step: VisualStep): void {
    for (const cue of soulCuesForStep(step))
      this.nodes[cue.side]?.soul.react(cue.cue, this.reduced);
    for (const cue of speechCuesForStep(step)) {
      if (this.speech.busy(performance.now())) break;
      this.say(cue.side, cue.trigger);
    }
  }

  // ---------------------------------------------------------------- statuses

  private rebuildStatuses(side: Side, node: SideNode, ids: readonly StatusId[]): void {
    const want = new Set(ids);
    for (const [id, vis] of [...node.statuses]) {
      if (!want.has(id) || this.reduced !== vis.reducedBuilt) {
        vis.destroy();
        node.statuses.delete(id);
      }
    }
    for (const id of want) {
      if (!node.statuses.has(id)) node.statuses.set(id, this.makeStatus(side, node, id));
    }
    this.restoreTint(node);
  }

  private addStatus(side: Side, id: StatusId): void {
    const node = this.nodes[side];
    if (!node || node.statuses.has(id)) return;
    node.statuses.set(id, this.makeStatus(side, node, id));
    this.restoreTint(node);
  }

  private makeStatus(side: Side, node: SideNode, id: StatusId): StatusVisual {
    const reducedBuilt = this.reduced;
    const tag = (v: Omit<StatusVisual, 'reducedBuilt'>): StatusVisual => ({ ...v, reducedBuilt });
    const x = this.bx(side);
    const root = node.rig.root;
    switch (id) {
      case 'burning': {
        const glow = this.add
          .image(x, GROUND_Y - 50, TEX.dot)
          .setTint(0xff7a2f)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(30)
          .setScale(2.6, 3.2)
          .setAlpha(0.22);
        let em: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
        if (!this.reduced && this.fx.budget.reserve(8, 600_000, performance.now()) > 0) {
          em = this.add
            .particles(0, 0, TEX.dot, {
              x: { min: x - 34, max: x + 34 },
              y: { min: GROUND_Y - 90, max: GROUND_Y - 10 },
              frequency: 90,
              lifespan: 650,
              speedY: { min: -110, max: -60 },
              speedX: { min: -18, max: 18 },
              scale: { start: 0.5, end: 0 },
              alpha: { start: 0.85, end: 0 },
              tint: [0xff7a2f, 0xffcf3f, 0xff3b1f],
              blendMode: 'ADD',
            })
            .setDepth(31);
        }
        return tag({
          destroy: () => {
            glow.destroy();
            em?.destroy();
          },
          update: (t) => {
            glow.setAlpha(this.reduced ? 0.25 : 0.18 + Math.sin(t / 130) * 0.06);
          },
        });
      }
      case 'soaked': {
        let em: Phaser.GameObjects.Particles.ParticleEmitter | null = null;
        if (!this.reduced && this.fx.budget.reserve(5, 600_000, performance.now()) > 0) {
          em = this.add
            .particles(0, 0, TEX.drop, {
              x: { min: x - 34, max: x + 34 },
              y: { min: GROUND_Y - 182, max: GROUND_Y - 176 },
              frequency: 230,
              lifespan: 700,
              speedY: { min: 40, max: 90 },
              gravityY: 260,
              scale: { start: 0.45, end: 0.2 },
              alpha: { start: 0.9, end: 0 },
              tint: 0x6cc2ff,
            })
            .setDepth(31);
        }
        return tag({
          destroy: () => {
            em?.destroy();
          },
        });
      }
      case 'frozen': {
        const g = this.add.graphics();
        const p = new Pen(g);
        p.fill(0x9be7ff, 0.28).rrect(-58, -205, 116, 214, 22);
        p.fill(0xffffff, 0.22).rrect(-50, -197, 28, 190, 12);
        p.line(5, 0xe0f7ff, 0.95).rrectStroke(-58, -205, 116, 214, 22);
        p.line(2, 0xffffff, 0.7).seg([-30, -170], [-8, -120]).seg([20, -150], [36, -96]);
        p.fill(0xe0f7ff, 0.9)
          .tri([-40, 9], [-30, 9], [-35, 30])
          .tri([10, 9], [22, 9], [16, 34])
          .tri([36, 9], [44, 9], [40, 24]);
        root.add(g);
        if (!this.reduced) {
          g.setScale(0.6).setAlpha(0);
          this.tweens.add({ targets: g, scale: 1, alpha: 1, duration: 260, ease: 'Back.easeOut' });
        }
        return tag({
          destroy: () => {
            g.destroy();
          },
        });
      }
      case 'cursed': {
        const g = this.add.graphics();
        const p = new Pen(g);
        p.line(3, 0xc08bff, 1).ring(0, 0, 16).ring(0, 0, 10);
        p.line(2, 0xe6ccff, 1)
          .stroke(hexPoints(13), true)
          .stroke(hexPoints(13, Math.PI / 2), true);
        const glow = this.add
          .image(0, 0, TEX.dot)
          .setTint(0x8d5cff)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(1.2);
        const c = this.add.container(0, -110, [glow, g]);
        root.add(c);
        return tag({
          destroy: () => {
            c.destroy();
          },
          update: (t) => {
            if (this.reduced) {
              c.setPosition(0, -215).setAngle(0);
              return;
            }
            const a = t / 700;
            c.setPosition(Math.cos(a) * 56, -105 + Math.sin(a) * 26);
            g.setAngle((t / 6) % 360);
          },
        });
      }
    }
  }

  // ---------------------------------------------------------------- shield & companion

  private setShield(side: Side, on: boolean, golden: boolean, animate: boolean): void {
    const node = this.nodes[side];
    if (!node) return;
    const old = node.shield;
    if (!on) {
      if (!old) return;
      node.shield = null;
      if (animate && !this.reduced) {
        this.shatterShield(old);
      } else if (animate) {
        this.tweens.add({
          targets: old.c,
          alpha: 0,
          duration: 150,
          onComplete: () => {
            old.c.destroy();
          },
        });
      } else {
        old.c.destroy();
      }
      return;
    }
    if (old && old.golden === golden) return;
    old?.c.destroy();
    const r = golden ? 122 : 90;
    const color = golden ? 0xffd24a : 0x7fd0ff;
    const g = this.add.graphics();
    const p = new Pen(g);
    const outer = hexPoints(r);
    p.fill(color, golden ? 0.2 : 0.14).poly(outer);
    p.line(1.5, color, 0.3);
    const inner = hexPoints(r * 0.6);
    p.stroke(inner, true);
    for (let i = 0; i < 6; i += 1) {
      const a = outer[i];
      const b = inner[i];
      if (a && b) p.seg(a, b);
    }
    p.line(golden ? 12 : 9, color, 0.2).stroke(outer, true);
    p.line(golden ? 5 : 4, color, 0.95).stroke(outer, true);
    p.line(2, 0xffffff, 0.75).stroke([outer[4] ?? [0, 0], outer[5] ?? [0, 0]]);
    p.line(2, 0xffffff, 0.5).stroke([outer[3] ?? [0, 0], outer[4] ?? [0, 0]]);
    if (golden) p.line(2, 0xfff3b0, 0.8).stroke(hexPoints(r - 14), true);
    const glow = this.add
      .image(0, 0, TEX.dot)
      .setTint(color)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(r / 18)
      .setAlpha(0.22);
    const cracks = this.add.graphics();
    const c = this.add.container(this.bx(side), GROUND_Y - BODY_DY, [glow, g, cracks]).setDepth(20);
    node.shield = { c, cracks, golden, r, color, crackCount: 0 };
    if (animate) {
      c.setAlpha(0);
      if (this.reduced) {
        this.tweens.add({ targets: c, alpha: 1, duration: 200 });
      } else {
        c.setScale(0.2);
        this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 360, ease: 'Back.easeOut' });
        this.fx.ring(c.x, c.y, color, r / 40, 420, { depth: 21 });
      }
    }
  }

  private shatterShield(s: ShieldNode): void {
    this.fx.burst(s.c.x, s.c.y, {
      tex: TEX.shard,
      tint: [s.color, 0xffffff],
      count: 20,
      speed: [80, 260],
      life: [400, 800],
      scale: [0.9, 0.2],
      spin: true,
      gravity: 240,
    });
    this.tweens.add({
      targets: s.c,
      alpha: 0,
      scale: 1.25,
      duration: 220,
      onComplete: () => {
        s.c.destroy();
      },
    });
  }

  private shieldAbsorb(side: Side): void {
    const node = this.nodes[side];
    const s = node?.shield;
    if (!s) return;
    // the attacker is on the opposite side: impact faces them
    const facing = side === 'left' ? 1 : -1;
    const ix = s.c.x + facing * s.r * 0.86;
    const iy = s.c.y + Phaser.Math.Between(-24, 24);
    this.fx.ring(ix, iy, s.color, 1.3, 380, { depth: 22, squash: 1.6 });
    this.fx.burst(ix, iy, {
      tex: TEX.spark,
      tint: [s.color, 0xffffff],
      count: 8,
      speed: [40, 150],
      life: 380,
      scale: [0.5, 0],
    });
    this.tweens.add({ targets: s.c, scale: 1.1, duration: 70, yoyo: true });
    this.tweens.add({ targets: s.c, alpha: 0.55, duration: 60, yoyo: true, repeat: 1 });
    // crack lines radiating from the impact point (local space)
    const pen = new Pen(s.cracks);
    const lx = facing * s.r * 0.86;
    const ly = iy - s.c.y;
    const n = 2 + Math.min(2, s.crackCount);
    s.crackCount += 1;
    pen.line(2.5, 0xffffff, 0.9);
    for (let i = 0; i < n; i += 1) {
      const ang = Math.PI + (facing === 1 ? 0 : Math.PI) + Phaser.Math.FloatBetween(-1.1, 1.1);
      const pts: Pt[] = [[lx, ly]];
      let cx = lx;
      let cy = ly;
      for (let k = 0; k < 3; k += 1) {
        cx += Math.cos(ang + Phaser.Math.FloatBetween(-0.5, 0.5)) * 16;
        cy += Math.sin(ang + Phaser.Math.FloatBetween(-0.5, 0.5)) * 16;
        pts.push([cx, cy]);
      }
      pen.stroke(pts);
    }
  }

  /** The Billi summon makes the persistent cat glow (cosmetic; the portal moment is separate). */
  private setBilli(side: Side, on: boolean): void {
    const node = this.nodes[side];
    if (node) setCatPowered(node.cat, on);
  }

  private placeCat(side: Side, skin: CatSkin): CatRig {
    const rig = buildCat(this, skin, this.time.now, side === 'left' ? 0 : 1700);
    const dir = dirOf(side);
    rig.root
      .setPosition(this.bx(side) + dir * CAT_OFFSET[this.tall ? 'tall' : 'wide'], GROUND_Y + 2)
      .setScale(dir * CAT_SCALE, CAT_SCALE)
      .setDepth(11);
    return rig;
  }

  private cloneWizard(
    side: Side,
    tint: number,
    alpha: number,
  ): Phaser.GameObjects.Container | null {
    const node = this.nodes[side];
    if (!node) return null;
    const rig = buildWizard(this, node.characterId);
    rig.root.setScale(dirOf(side), 1).setAlpha(alpha);
    tintWizard(rig, tint, true);
    return rig.root;
  }

  private catReact(side: Side, reaction: CatReaction): void {
    const node = this.nodes[side];
    if (!node) return;
    playCatReaction(this, this.fx, node.cat, reaction, this.time.now, this.reduced);
    if (reaction === 'hiss') this.onSfx('cat_hiss');
    else if (reaction === 'power_up') this.onSfx('cat_purr');
    else if (reaction === 'celebrate') this.onSfx('cat_meow');
  }

  private setOverdrive(side: Side): void {
    const node = this.nodes[side];
    if (!node) return;
    node.soul.setState({ ...node.soul.current, overdrive: true }, this.reduced);
  }

  /**
   * Savita Billi's paw-slash: the cat leaps across the arena, claws the opponent's face (or
   * whiffs / bounces off, depending on the server's outcome), then hops home in the background
   * and pops its boon at its owner. Timing and poses come from pawSlashSpec.ts.
   */
  private async pawSlash(side: Side, outcome: SlashOutcome, dur: number): Promise<void> {
    const node = this.nodes[side];
    const victimSide = other(side);
    const victim = this.nodes[victimSide];
    if (!node) return;
    const dir = dirOf(side);
    const cat = node.cat;
    const geom: PawGeom = {
      home: this.catHome(side),
      face: { x: this.bx(victimSide), y: GROUND_Y - 112 },
      dir,
    };
    const timing = pawTiming(dur);
    const apply = (p: PawPose): void => {
      cat.root
        .setPosition(p.x, p.y)
        .setAngle(p.angle * dir)
        .setScale(dir * CAT_SCALE * p.sx, CAT_SCALE * p.sy);
    };
    cat.lastActiveMs = this.time.now;
    cat.root.setDepth(45);
    this.onSfx('billi');
    let lastPhase = 'crouch';
    const onPhase = (phase: string): void => {
      if (phase === 'leap') {
        this.fx.burst(geom.home.x, geom.home.y, {
          tint: [0xffe2b8, 0xffffff],
          count: 6,
          speed: [20, 90],
          life: 380,
          scale: [0.7, 0],
          blend: 'NORMAL',
          angle: [-170, -10],
        });
      } else if (phase === 'slash') {
        this.pawSlashImpact(victimSide, outcome, geom, timing.slashMs);
        if (outcome === 'dodged' && victim)
          void this.stepDodge(victimSide, timing.slashMs + timing.reactMs);
      } else if (phase === 'react' && outcome === 'dodged') {
        const o = overshootPoint(geom);
        for (let i = 0; i < 4; i += 1)
          this.fx.burst(o.x - dir * i * 12, GROUND_Y + 2, {
            tint: 0xdfeeea,
            count: 1,
            speed: [10, 40],
            life: 520,
            scale: [0.8, 2],
            alpha: [0.6, 0],
            blend: 'NORMAL',
            angle: [-170, -10],
          });
      }
    };
    const proxy = { t: 0 };
    await this.tw({
      targets: proxy,
      t: 1,
      duration: timing.totalMs,
      ease: 'Linear',
      onUpdate: () => {
        const ph = phaseAt(proxy.t).phase;
        if (ph !== lastPhase) {
          lastPhase = ph;
          onPhase(ph);
        }
        apply(pawPose(outcome, geom, proxy.t));
      },
    });
    const end = pawEndPose(outcome, geom);
    const task = this.returnCat(side, end, geom, timing.returnMs, dur);
    this.catTasks.add(task);
    void task.finally(() => {
      this.catTasks.delete(task);
    });
  }

  /** Claws / bonk / whoosh at the moment the cat reaches the opponent. */
  private pawSlashImpact(
    victimSide: Side,
    outcome: SlashOutcome,
    geom: PawGeom,
    slashMs: number,
  ): void {
    const victim = this.nodes[victimSide];
    if (outcome === 'landed') {
      void clawStrokes(this, this.fx, geom.face, geom.dir, slashMs, false, (i) => {
        if (i === 0) {
          this.onSfx('cat_hiss');
          this.ctx.shake(110, 0.005);
        }
        if (victim)
          this.tweens.add({
            targets: victim.rig.headG,
            angle: (i % 2 === 0 ? 1 : -1) * 9,
            duration: 70,
            yoyo: true,
            onComplete: () => {
              victim.rig.headG.setAngle(0);
            },
          });
      });
      return;
    }
    if (outcome === 'dodged') {
      this.onSfx('dodge');
      return;
    }
    const b = barrierPoint(geom);
    const color = outcome === 'reflected' ? 0xbfeaff : 0xff8fc8;
    this.fx.ring(b.x + geom.dir * 16, b.y - 22, color, 1.8, 420, { depth: 46 });
    this.fx.burst(b.x + geom.dir * 16, b.y - 22, {
      tex: TEX.spark,
      tint: [color, 0xffffff],
      count: 10,
      speed: [50, 170],
      life: 420,
      scale: [0.6, 0],
    });
    this.ctx.shake(100, 0.004);
  }

  /** The cat hops back to its owner, then pops the boon (heal / shield / guard) as before. */
  private async returnCat(
    side: Side,
    from: PawPose,
    geom: PawGeom,
    returnMs: number,
    stepMs: number,
  ): Promise<void> {
    const node = this.nodes[side];
    if (!node) return;
    const dir = geom.dir;
    const proxy = { u: 0 };
    await this.tw({
      targets: proxy,
      u: 1,
      duration: Math.max(120, returnMs),
      ease: 'Linear',
      onUpdate: () => {
        const p = returnPose(from, geom.home, proxy.u);
        node.cat.root
          .setPosition(p.x, p.y)
          .setAngle(p.angle * dir)
          .setScale(dir * CAT_SCALE * p.sx, CAT_SCALE * p.sy);
      },
    });
    this.resetCat(side, node);
    await this.summonBilli(side, Math.max(500, stepMs * 0.55));
  }

  private async summonBilli(side: Side, dur: number): Promise<void> {
    const node = this.nodes[side];
    if (!node) return;
    const cat = node.cat;
    const x = cat.root.x;
    const y = GROUND_Y - 28;
    const portal = this.add
      .image(x, y, TEX.ring)
      .setTint(0xff7fb8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(12)
      .setScale(0, 0);
    const glow = this.add
      .image(x, y, TEX.dot)
      .setTint(0xff7fb8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(12)
      .setScale(0)
      .setAlpha(0.7);
    void this.tw({
      targets: portal,
      scaleX: 0.5,
      scaleY: 0.85,
      duration: dur * 0.22,
      ease: 'Back.easeOut',
    });
    void this.tw({ targets: glow, scale: 2.2, duration: dur * 0.22 });
    this.tweens.add({ targets: portal, angle: 360, duration: dur, ease: 'Linear' });
    await this.wait(dur * 0.22);
    this.fx.burst(x, y, {
      tex: TEX.heart,
      tint: [0xff7fb8, 0xffb3d9],
      count: 12,
      speed: [40, 120],
      life: [800, 1200],
      scale: [0.7, 0.2],
      gravity: -50,
      angle: [-150, -30],
      blend: 'NORMAL',
    });
    this.fx.burst(x, y, {
      tex: TEX.spark,
      tint: 0xffe1f0,
      count: 10,
      speed: [40, 160],
      life: 500,
      scale: [0.5, 0],
    });
    setCatPowered(cat, true);
    this.catReact(side, 'power_up');
    await this.wait(dur * 0.5);
    await this.tw({ targets: [portal, glow], scale: 0, alpha: 0, duration: dur * 0.2 });
    portal.destroy();
    glow.destroy();
  }

  // ---------------------------------------------------------------- reduced motion

  private runReduced(step: VisualStep, budget: TimeBudget): void {
    const float = (side: Side, text: string, color: string, size = 34, dy = 70): void => {
      const p = this.bodyPoint(side);
      this.fx.float(p.x, p.y - dy, text, { color, size, still: true, holdMs: 600 });
    };
    for (const cue of catCuesForStep(step)) this.catReact(cue.side, cue.reaction);
    this.personality(step);
    switch (step.kind) {
      case 'reveal':
        void this.revealReduced(step, budget.take(420));
        break;
      case 'hit':
        float(
          step.side,
          step.healthDamage > 0 ? `-${step.healthDamage}` : 'Blocked',
          step.healthDamage > 0 ? '#ff4d4d' : '#6cc8ff',
          step.big ? 64 : 56,
        );
        if (step.absorbed > 0) float(step.side, `${step.absorbed} absorbed`, '#6cc8ff', 24, 20);
        if (step.superEffective)
          void this.banner('SUPER EFFECTIVE!', {
            size: 36,
            color: '#ff9a3d',
            y: 110,
            transient: true,
          });
        break;
      case 'burn':
        float(step.side, `-${step.damage}`, '#ff9a4d');
        break;
      case 'heal':
        float(step.side, `+${step.amount}`, '#7dffa8');
        break;
      case 'shield':
        this.setShield(step.side, true, step.golden, true);
        break;
      case 'shield_end':
        this.setShield(step.side, false, false, true);
        break;
      case 'billi':
        this.setBilli(step.side, true);
        if (step.slash) {
          this.catReact(step.side, 'power_up');
          if (step.slash === 'landed') float(other(step.side), 'SLASH!', '#ff9ad0', 34, 100);
          else if (step.slash === 'dodged') float(other(step.side), 'MISS', '#7fe0c4');
        }
        break;
      case 'overdrive':
        this.setOverdrive(step.side);
        break;
      case 'dodge':
        float(step.side, 'MISS', '#7fe0c4');
        void this.banner('DODGED!', {
          size: 36,
          color: '#7fe0c4',
          stroke: '#0c3a30',
          y: 110,
          transient: true,
        });
        break;
      case 'counter':
        float(step.side, 'COUNTERED!', '#ff6fb5', 30);
        void this.banner('COUNTERED!', {
          size: 36,
          color: '#ff8fc8',
          stroke: '#4a0d2e',
          y: 110,
          transient: true,
        });
        break;
      case 'status':
        this.addStatus(step.side, step.status);
        break;
      case 'ultimate':
        void this.banner(ACTION_DISPLAY[step.actionId].name.toUpperCase(), {
          size: 42,
          color: '#fff3b0',
          y: 110,
        });
        break;
      case 'prediction':
        float(
          step.side,
          step.correct ? 'READ!' : 'MISREAD',
          step.correct ? '#ffd24a' : '#aab6e8',
          34,
          110,
        );
        break;
      case 'decoy':
        float(step.side, 'DECOY!', '#d9c8ff', 30, 90);
        break;
      case 'fake_ultimate':
        float(step.side, 'BLUFF!', '#ff8fc8', 36, 100);
        break;
      case 'reflect':
        float(step.side, 'REFLECTED!', '#bfeaff', 30, 90);
        break;
      case 'passive': {
        const d = PASSIVE_DISPLAY[step.passive];
        float(
          step.side,
          passiveLabel(d.name, d.stackLabel, step.effect, step.stacks),
          '#ffffff',
          22,
          120,
        );
        break;
      }
      case 'event_effect':
        float(
          step.side,
          step.resource === 'mana' ? `+${String(step.amount)} mana` : `+${String(step.amount)}`,
          step.resource === 'mana' ? '#7fb8ff' : '#7dffa8',
          28,
          100,
        );
        break;
      case 'hazard_warning': {
        const d = HAZARD_DISPLAY[step.hazardId];
        void this.banner(`⚠ ${d.name.toUpperCase()} NEXT ROUND`, {
          size: 30,
          color: d.color,
          y: 112,
          transient: true,
        });
        break;
      }
      case 'hazard_trigger': {
        const d = HAZARD_DISPLAY[step.hazardId];
        void this.banner(`${d.name.toUpperCase()}!`, { size: 44, color: d.color, y: 130 });
        for (const h of step.hits) {
          if (h.healthDamage > 0) float(h.side, `-${String(h.healthDamage)}`, '#ff6a4d', 44);
          else if (h.shieldGained > 0)
            float(h.side, `+${String(h.shieldGained)} shield`, '#ffd24a', 30);
          else if (h.status) float(h.side, STATUS_DISPLAY[h.status].name, '#ffffff', 26, 100);
        }
        break;
      }
      case 'combo': {
        const c = comboVisual(step.combo, step.bonus);
        float(step.target, c.text, c.color, 40, 120);
        break;
      }
      case 'sudden_death':
        void this.banner('SUDDEN DEATH', { size: 54, color: '#ff2e63', stroke: '#2a0010', y: 150 });
        for (const side of ['left', 'right'] as const) float(side, '1 HP', '#ff7a9a', 36, 110);
        break;
      case 'hesitate':
        float(step.side, 'HESITATED', '#c4cad8', 28, 100);
        break;
      case 'ko': {
        const node = this.nodes[step.side];
        if (node) {
          node.ko = true;
          this.applySlump(step.side, node);
          this.restoreTint(node);
          node.soul.setState({ ...node.soul.current, defeated: true }, true);
        }
        if (!step.draw || step.side === 'left')
          void this.banner(step.draw ? 'DRAW!' : 'K.O.!', {
            size: 64,
            color: '#ff4d4d',
            stroke: '#3a0000',
            y: 140,
          });
        break;
      }
      default:
        break;
    }
  }

  private async revealReduced(
    step: Extract<VisualStep, { kind: 'reveal' }>,
    ms: number,
  ): Promise<void> {
    const cards: Phaser.GameObjects.Container[] = [];
    for (const side of ['left', 'right'] as const) {
      const id = side === 'left' ? step.left : step.right;
      if (!id) continue;
      const card = buildSpellCard(this, id);
      card.back.setVisible(false);
      card.front.setVisible(true);
      card.container
        .setPosition(side === 'left' ? 290 : 510, 205)
        .setDepth(75)
        .setAlpha(0);
      cards.push(card.container);
    }
    await this.tw({ targets: cards, alpha: 1, duration: 140 });
    await this.wait(Math.max(0, ms - 280));
    await this.tw({ targets: cards, alpha: 0, duration: 140 });
    for (const c of cards) c.destroy();
  }

  // ---------------------------------------------------------------- motion steps

  private async runStep(item: PlanItem): Promise<void> {
    const { step, durationMs: dur } = item;
    for (const cue of catCuesForStep(step)) this.catReact(cue.side, cue.reaction);
    this.personality(step);
    switch (step.kind) {
      case 'reveal':
        return this.stepReveal(step, dur);
      case 'cast':
        return this.stepCast(step.side, step.actionId, step.offensive, dur);
      case 'projectile':
        return flyProjectile(this.ctx, step, dur);
      case 'hit':
        return this.stepHit(step, dur);
      case 'burn': {
        const p = this.bodyPoint(step.side);
        this.fx.float(p.x, p.y - 70, `-${step.damage}`, { color: '#ff9a4d', size: 56 });
        return burnEffect(this.ctx, step.side, dur);
      }
      case 'shield':
        return this.stepShield(step, dur);
      case 'shield_end':
        this.setShield(step.side, false, false, true);
        return this.wait(dur);
      case 'dodge':
        return this.stepDodge(step.side, dur);
      case 'counter':
        void this.banner('COUNTERED!', {
          size: 46,
          color: '#ff8fc8',
          stroke: '#4a0d2e',
          y: 110,
          holdMs: 500,
          transient: true,
        });
        return shatterRune(this.ctx, step.side, step.cancelledSide, dur);
      case 'heal': {
        const p = this.bodyPoint(step.side);
        this.fx.float(p.x, p.y - 70, `+${step.amount}`, { color: '#7dffa8', size: 40 });
        return healEffect(this.ctx, step.side, step.drainFrom, dur);
      }
      case 'billi':
        return step.slash
          ? this.pawSlash(step.side, step.slash, dur)
          : this.summonBilli(step.side, dur);
      case 'overdrive':
        this.setOverdrive(step.side);
        return this.wait(dur);
      case 'coins':
        return coinsEffect(this.ctx, step.from, step.to, dur).then(() => {
          const b = this.bodyPoint(step.to);
          this.fx.float(b.x, b.y - 100, `+${step.amount} mana`, { color: '#ffcf3f', size: 30 });
        });
      case 'banka_charge':
        return bankaCharge(this.ctx, step.side, dur);
      case 'status': {
        const p = this.bodyPoint(step.side);
        this.addStatus(step.side, step.status);
        this.fx.float(p.x, p.y - 125, STATUS_DISPLAY[step.status].name, {
          color: '#ffffff',
          size: 26,
        });
        return this.wait(dur);
      }
      case 'ko':
        return this.stepKo(step.side, step.draw, dur);
      case 'victory':
        return this.stepVictory(step.side, dur);
      case 'ultimate':
        return playUltimate(this.ctx, step.side, step.target, step.actionId, dur);
      case 'prediction':
        return predictionEffect(this.ctx, step, dur);
      case 'decoy':
        return decoyEffect(this.ctx, step, dur);
      case 'fake_ultimate':
        return fakeUltimateEffect(this.ctx, step, dur);
      case 'reflect':
        return reflectEffect(this.ctx, step, dur);
      case 'passive':
        return passiveEffect(this.ctx, step, dur);
      case 'event_effect':
        return eventEffect(this.ctx, step, dur);
      case 'hazard_warning':
        return hazardWarningEffect(this.ctx, step, dur);
      case 'hazard_trigger':
        return hazardTriggerEffect(this.ctx, step, dur);
      case 'combo':
        return comboEffect(this.ctx, step, dur);
      case 'sudden_death':
        return this.stepSuddenDeath(dur);
      case 'hesitate':
        return this.stepHesitate(step.side, dur);
    }
  }

  private async stepHesitate(side: Side, dur: number): Promise<void> {
    const b = this.bodyPoint(side);
    this.fx.float(b.x, b.y - 110, '⏳ HESITATED', { color: '#c4cad8', size: 28 });
    this.fx.burst(b.x + dirOf(side) * 40, b.y - 10, {
      tint: [0x9aa3b2, 0xdfe5f0],
      count: 8,
      speed: [20, 80],
      life: 600,
      scale: [0.8, 0],
      gravity: -40,
      blend: 'NORMAL',
    });
    await this.wait(dur);
  }

  /** Dark vignette, the SUDDEN DEATH slam, then both wizards revive with a heartbeat pulse. */
  private async stepSuddenDeath(dur: number): Promise<void> {
    this.dim(0.5, 300);
    this.vignette(1, 300);
    this.cameras.main.shake(320, 0.014);
    const red = this.add
      .rectangle(ARENA_W / 2, ARENA_H / 2, 1200, 700, 0x9a0a30, 0)
      .setDepth(52)
      .setScrollFactor(0)
      .setBlendMode(Phaser.BlendModes.ADD);
    void this.tw({ targets: red, alpha: 0.2, duration: 360, yoyo: true, hold: dur * 0.3 });
    const slam = this.banner('SUDDEN DEATH', {
      size: 70,
      color: '#ff2e63',
      stroke: '#2a0010',
      y: 160,
      holdMs: 1000,
    });
    await this.wait(dur * 0.3);
    const pulses: Array<Promise<void>> = [];
    for (const side of ['left', 'right'] as const) {
      const node = this.nodes[side];
      const b = this.bodyPoint(side);
      this.fx.glow(b.x, b.y, 0xff2e63, 4.5, 700);
      this.fx.ring(b.x, b.y, 0xff6f8f, 2.4, 650, { squash: 0.5 });
      this.fx.float(b.x, b.y - 120, '1 HP', { color: '#ff7a9a', size: 40 });
      if (!node) continue;
      const proxy = { t: 0 };
      const dir = dirOf(side);
      pulses.push(
        this.tw({
          targets: proxy,
          t: dur * 0.7,
          duration: dur * 0.7,
          ease: 'Linear',
          onUpdate: () => {
            const k = heartbeatScale(proxy.t);
            node.rig.root.setScale(dir * k, k);
          },
        }).then(() => {
          node.rig.root.setScale(dir, 1);
        }),
      );
    }
    await Promise.all([...pulses, slam]);
    red.destroy();
  }

  private async stepReveal(
    step: Extract<VisualStep, { kind: 'reveal' }>,
    dur: number,
  ): Promise<void> {
    const sides = (['left', 'right'] as const).filter((s) =>
      s === 'left' ? step.left : step.right,
    );
    if (sides.length === 0) return;
    const cards = sides.map((side) => {
      const id = (side === 'left' ? step.left : step.right) as ActionId;
      const card = buildSpellCard(this, id);
      const color = hex(ACTION_DISPLAY[id].color);
      const glow = this.add
        .image(0, 0, TEX.dot)
        .setTint(color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(4.2)
        .setAlpha(0);
      card.container.addAt(glow, 0);
      const tx = sides.length === 1 ? ARENA_W / 2 : side === 'left' ? 285 : 515;
      card.container
        .setPosition(side === 'left' ? -120 : ARENA_W + 120, 205)
        .setDepth(75)
        .setScale(1.12);
      return { side, card, glow, tx, id };
    });
    const vs =
      sides.length === 2
        ? this.add
            .text(ARENA_W / 2, 205, 'VS', {
              fontFamily: DISPLAY_FONT,
              fontSize: '54px',
              color: '#ffd24a',
              stroke: '#3a1a00',
              strokeThickness: 9,
            })
            .setOrigin(0.5)
            .setDepth(76)
            .setScale(0)
        : null;
    const slide = dur * 0.2;
    const flip = dur * 0.3;
    const hold = dur * 0.22;
    const fly = dur * 0.28;
    await Promise.all(
      cards.map((c) =>
        this.tw({ targets: c.card.container, x: c.tx, duration: slide, ease: 'Back.easeOut' }),
      ),
    );
    if (vs) void this.tw({ targets: vs, scale: 1, duration: flip, ease: 'Back.easeOut' });
    // flip both simultaneously
    await Promise.all(
      cards.map((c) =>
        this.tw({ targets: c.card.container, scaleX: 0, duration: flip / 2, ease: 'Quad.easeIn' }),
      ),
    );
    for (const c of cards) {
      c.card.back.setVisible(false);
      c.card.front.setVisible(true);
      this.tweens.add({ targets: c.glow, alpha: 0.5, duration: flip });
    }
    await Promise.all(
      cards.map((c) =>
        this.tw({
          targets: c.card.container,
          scaleX: 1.12,
          duration: flip / 2,
          ease: 'Back.easeOut',
        }),
      ),
    );
    for (const c of cards)
      this.fx.burst(c.tx, 205, {
        tex: TEX.spark,
        tint: [hex(ACTION_DISPLAY[c.id].color), 0xffffff],
        count: 10,
        speed: [60, 180],
        life: 450,
        scale: [0.5, 0],
      });
    await this.wait(hold);
    vs?.destroy();
    await Promise.all(
      cards.map((c) => {
        const to = this.bodyPoint(c.side);
        return this.tw({
          targets: c.card.container,
          x: to.x,
          y: to.y - 40,
          scale: 0.2,
          alpha: 0,
          duration: fly,
          ease: 'Cubic.easeIn',
        });
      }),
    );
    for (const c of cards) c.card.container.destroy();
  }

  /** Raises/lowers the staff arm while keeping the staff mostly upright. */
  private armTo(node: SideNode, angle: number, ms: number, ease: string): Promise<void> {
    void this.tw({ targets: node.rig.staffG, angle: -angle * 0.8, duration: ms, ease });
    return this.tw({ targets: node.rig.armFrontPose, angle, duration: ms, ease });
  }

  private pickColor(actionId: ActionId): number {
    return hex(ACTION_DISPLAY[actionId].color);
  }

  private async stepCast(
    side: Side,
    actionId: ActionId,
    offensive: boolean,
    dur: number,
  ): Promise<void> {
    const node = this.nodes[side];
    if (!node) return;
    const { fx: body } = node.rig;
    const orb = this.orbPoint(side);
    const color = this.pickColor(actionId);
    node.rig.orbGlow.setTint(color);
    this.fx.glow(orb.x, orb.y, color, 3.4, dur);
    this.fx.burst(orb.x, orb.y, {
      tex: TEX.spark,
      tint: [color, 0xffffff],
      count: 8,
      speed: [30, 110],
      life: 380,
      scale: [0.5, 0],
    });
    void this.armTo(node, -70, dur * 0.5, 'Back.easeOut');
    await this.tw({
      targets: body,
      angle: -7,
      scaleY: 1.03,
      duration: dur * 0.5,
      ease: 'Quad.easeOut',
    });
    if (offensive) {
      void this.armTo(node, -25, dur * 0.2, 'Quad.easeIn');
      await this.tw({
        targets: body,
        angle: 6,
        x: 26,
        scaleY: 1,
        duration: dur * 0.2,
        ease: 'Quad.easeIn',
      });
      this.fx.ring(this.orbPoint(side).x, this.orbPoint(side).y, color, 1.1, 260);
    } else {
      await this.wait(dur * 0.2);
    }
    void this.armTo(node, 0, dur * 0.3, 'Quad.easeOut');
    await this.tw({
      targets: body,
      angle: 0,
      x: 0,
      scaleY: 1,
      duration: dur * 0.3,
      ease: 'Quad.easeOut',
    });
    node.rig.orbGlow.setTint(node.rig.orbColor);
  }

  private bankaPose(side: Side, name: 'charge' | 'release'): void {
    const node = this.nodes[side];
    if (!node || this.reduced) return;
    const { fx: body } = node.rig;
    if (name === 'charge') {
      void this.armTo(node, -85, 500, 'Back.easeOut');
      this.tweens.add({ targets: body, angle: -9, y: -16, duration: 900, ease: 'Sine.easeOut' });
    } else {
      void this.armTo(node, -20, 120, 'Quad.easeIn');
      this.tweens.add({ targets: body, angle: 8, y: 0, x: 22, duration: 140, ease: 'Quad.easeIn' });
      this.time.delayedCall(450, () => {
        void this.armTo(node, 0, 300, 'Linear');
        this.tweens.add({ targets: body, angle: 0, x: 0, duration: 300 });
      });
    }
  }

  private async stepShield(
    step: Extract<VisualStep, { kind: 'shield' }>,
    dur: number,
  ): Promise<void> {
    const node = this.nodes[step.side];
    const p = this.bodyPoint(step.side);
    if (step.earth) {
      // rock slabs rise into a wall in front of the caster
      const dir = dirOf(step.side);
      for (let i = 0; i < 5; i += 1) {
        const g = this.add.graphics().setDepth(19);
        const pen = new Pen(g);
        const h = 54 + (i % 2) * 16;
        pen.fill(0x8a6030).poly([
          [-12, 0],
          [-14, -h + 12],
          [0, -h],
          [14, -h + 10],
          [12, 0],
        ]);
        pen.fill(0xb98b4e).poly([
          [-8, -4],
          [-9, -h + 14],
          [0, -h + 4],
          [4, -4],
        ]);
        const x = p.x + dir * (58 + i * 11);
        g.setPosition(x, GROUND_Y + 6 + i * 0).setScale(1, 0.05);
        this.tweens.add({
          targets: g,
          scaleY: 1,
          duration: 260,
          delay: i * 50,
          ease: 'Back.easeOut',
        });
        this.fx.burst(x, GROUND_Y + 4, {
          tint: 0xb98b4e,
          count: 4,
          speed: [20, 80],
          life: 500,
          scale: [0.6, 1.2],
          alpha: [0.5, 0],
          blend: 'NORMAL',
          angle: [-160, -20],
        });
        this.tweens.add({
          targets: g,
          alpha: 0,
          delay: dur + 300,
          duration: 300,
          onComplete: () => {
            g.destroy();
          },
        });
      }
      this.ctx.shake(160, 0.004);
    }
    this.setShield(step.side, true, step.golden, true);
    if (node?.shield) this.fx.glow(node.shield.c.x, node.shield.c.y, node.shield.color, 4, 400, 21);
    this.fx.float(p.x, p.y - 115, `+${step.amount} shield`, {
      color: step.golden ? '#ffd24a' : '#9fd8ff',
      size: 28,
    });
    await this.wait(dur);
  }

  private async stepDodge(side: Side, dur: number): Promise<void> {
    const node = this.nodes[side];
    if (!node) return;
    const p = this.bodyPoint(side);
    const dir = dirOf(side);
    for (let i = 0; i < 8; i += 1) {
      const x = p.x + (i - 3.5) * 14;
      this.fx.burst(x, GROUND_Y - 10, {
        tint: 0xdfeeea,
        count: 1,
        speed: [10, 50],
        life: 600,
        scale: [0.9, 2.2],
        alpha: [0.7, 0],
        blend: 'NORMAL',
        angle: [-160, -20],
      });
    }
    this.fx.ring(p.x, GROUND_Y + 4, 0x7fe0c4, 1.6, dur * 0.8, { squash: 0.25, depth: 9 });
    this.fx.float(p.x, p.y - 75, 'MISS', { color: '#7fe0c4', size: 40 });
    void this.banner('DODGED!', {
      size: 46,
      color: '#7fe0c4',
      stroke: '#0c3a30',
      y: 110,
      holdMs: 450,
      transient: true,
    });
    const { root, fx: body } = node.rig;
    tintWizard(node.rig, 0xbff3ff, true);
    this.tweens.add({ targets: root, alpha: 0.3, duration: dur * 0.2 });
    await this.tw({ targets: body, x: -dir * -0 - 46, duration: dur * 0.3, ease: 'Quad.easeOut' });
    await this.wait(dur * 0.2);
    this.restoreTint(node);
    this.tweens.add({ targets: root, alpha: 1, duration: dur * 0.25 });
    await this.tw({ targets: body, x: 0, duration: dur * 0.25, ease: 'Back.easeOut' });
  }

  private async stepHit(step: Extract<VisualStep, { kind: 'hit' }>, dur: number): Promise<void> {
    const node = this.nodes[step.side];
    if (!node) return;
    const p = this.bodyPoint(step.side);
    const dmg = step.healthDamage;
    if (step.big) await bankaImpact(this.ctx, step.side, dmg > 0);
    if (dmg > 0) {
      this.fx.float(p.x, p.y - 70, `-${dmg}`, {
        color: '#ff4d4d',
        size: step.big ? 96 : dmg >= 15 ? 76 : 64,
      });
    } else if (step.absorbed > 0) {
      this.fx.float(p.x, p.y - 70, 'Blocked', { color: '#6cc8ff', size: 36 });
    }
    if (step.absorbed > 0) {
      this.fx.float(
        p.x + (step.side === 'left' ? 54 : -54),
        p.y - 20,
        `${step.absorbed} absorbed`,
        { color: '#6cc8ff', size: 26 },
      );
      this.shieldAbsorb(step.side);
    }
    if (step.superEffective) {
      void this.banner('SUPER EFFECTIVE!', {
        size: 46,
        color: '#ffae42',
        stroke: '#4a1a00',
        y: 110,
        holdMs: 550,
        transient: true,
      });
    }
    if (dmg <= 0) {
      await this.wait(dur * 0.5);
      return;
    }
    const dir = dirOf(step.side);
    const { fx: body } = node.rig;
    this.cameras.main.shake(shakeDurationMs(dmg, step.big), shakeIntensity(dmg, step.big));
    this.punch(punchZoom(dmg, step.big));
    tintWizard(node.rig, 0xffffff, true);
    this.time.delayedCall(110, () => {
      this.restoreTint(node);
    });
    await this.hitStop(hitStopMs(dmg, step.big));
    const knock = step.big ? 46 : Math.min(30, 12 + dmg);
    void this.tw({ targets: node.rig.headG, angle: -dir * -12, duration: dur * 0.2, yoyo: true });
    const heavy = step.heavy === true;
    await this.tw({
      targets: body,
      x: -knock,
      scaleX: heavy ? 1.32 : 1.14,
      scaleY: heavy ? 0.7 : 0.84,
      duration: dur * 0.22,
      ease: 'Quad.easeOut',
    });
    if (heavy)
      await this.tw({
        targets: body,
        x: -knock * 0.6,
        scaleX: 0.9,
        scaleY: 1.18,
        duration: dur * 0.14,
        ease: 'Quad.easeOut',
      });
    await this.tw({
      targets: body,
      x: 0,
      scaleX: 1,
      scaleY: 1,
      duration: dur * 0.4,
      ease: 'Back.easeOut',
    });
    node.rig.headG.setAngle(0);
  }

  private async stepKo(side: Side, draw: boolean, dur: number): Promise<void> {
    const node = this.nodes[side];
    if (!node) return;
    node.ko = true;
    const dir = dirOf(side);
    const { root } = node.rig;
    if (!draw || side === 'left') {
      void this.banner(draw ? 'DRAW!' : 'K.O.!', {
        size: 92,
        color: draw ? '#ffd24a' : '#ff4d4d',
        stroke: '#2a0000',
        y: 150,
        holdMs: 900,
      });
      this.slowMo(0.3, 300);
    }
    this.restoreTint(node);
    tintWizard(node.rig, 0xffffff, true);
    this.time.delayedCall(120, () => {
      this.restoreTint(node);
    });
    this.fx.burst(root.x, GROUND_Y - 60, {
      tex: TEX.spark,
      tint: [0xffffff, 0xffd24a],
      count: 14,
      speed: [80, 260],
      life: 500,
      scale: [0.7, 0],
    });
    this.cameras.main.shake(260, 0.01);
    void this.tw({
      targets: root,
      y: GROUND_Y - 70,
      duration: dur * 0.35,
      yoyo: true,
      ease: 'Quad.easeOut',
    });
    await this.tw({
      targets: root,
      angle: dir * -(360 + 26),
      x: this.bx(side) + dir * 56,
      alpha: 0.9,
      duration: dur * 0.9,
      ease: 'Cubic.easeOut',
    });
    this.applySlump(side, node);
    node.soul.setState({ ...node.soul.current, defeated: true }, this.reduced);
    this.fx.burst(root.x, GROUND_Y + 10, {
      tint: 0xb8b4c8,
      count: 8,
      speed: [30, 110],
      life: 600,
      scale: [0.8, 1.8],
      alpha: [0.5, 0],
      blend: 'NORMAL',
      angle: [-170, -10],
    });
  }

  private async stepVictory(side: Side, dur: number): Promise<void> {
    const node = this.nodes[side];
    if (!node) return;
    const { root, fx: body } = node.rig;
    this.fx.burst(root.x, GROUND_Y - 120, {
      tex: TEX.spark,
      tint: [0xffd24a, 0xffffff, 0xff7ab8, 0x7fd0ff],
      count: 30,
      speed: [120, 380],
      life: [700, 1200],
      scale: [0.8, 0],
      gravity: 220,
    });
    void this.armTo(node, -105, dur * 0.2, 'Back.easeOut');
    for (let i = 0; i < 2; i += 1) {
      await this.tw({ targets: body, scaleY: 0.88, scaleX: 1.08, duration: dur * 0.08 });
      await this.tw({
        targets: body,
        y: -46,
        scaleY: 1.1,
        scaleX: 0.95,
        duration: dur * 0.2,
        ease: 'Quad.easeOut',
      });
      await this.tw({
        targets: body,
        y: 0,
        scaleY: 1,
        scaleX: 1,
        duration: dur * 0.2,
        ease: 'Bounce.easeOut',
      });
      const orb = this.orbPoint(side);
      this.fx.glow(orb.x, orb.y, node.rig.orbColor, 3.5, 400);
      this.fx.burst(root.x, GROUND_Y - 150, {
        tex: TEX.spark,
        tint: [0xffd24a, 0xffffff],
        count: 10,
        speed: [60, 220],
        life: 700,
        scale: [0.6, 0],
        gravity: 160,
      });
    }
    void this.armTo(node, -95, 120, 'Linear');
  }

  /** Visible for tests/debug only. */
  getModel(): ArenaModel | null {
    return this.model;
  }
}
