/**
 * The persistent cat companion: one per player, drawn from code (like billiArt used to be) with
 * five cosmetic skins. Textures are generated once per skin. Purely visual: reactions are chosen by
 * catReactions.ts from visual steps, and nothing here touches rules.
 */
import Phaser from 'phaser';
import type { CatSkin } from '@golu/shared';
import { TEX, type Fx } from './fx';
import { CAT_PALETTES, catMood, isBlinking, type CatMood, type CatReaction } from './catReactions';
import { makePart } from './wizardArt';

export interface CatRig {
  root: Phaser.GameObjects.Container;
  hop: Phaser.GameObjects.Container;
  tail: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Image;
  eyesOpen: Phaser.GameObjects.Image;
  eyesClosed: Phaser.GameObjects.Image;
  aura: Phaser.GameObjects.Image;
  skin: CatSkin;
  /** Billi summon active: the cat glows. */
  powered: boolean;
  /** Match lost: the cat droops. */
  sad: boolean;
  /** Scene time (ms) of the last reaction; drives the sleepy/asleep mood. */
  lastActiveMs: number;
  mood: CatMood;
  zzz: Phaser.GameObjects.Text | null;
  blinkOffset: number;
  /** Scene time (ms) until which the cat is being petted: eyes shut, purring squish. */
  purrUntil: number;
}

export function buildCat(
  scene: Phaser.Scene,
  skin: CatSkin,
  nowMs: number,
  blinkOffset: number,
): CatRig {
  const c = CAT_PALETTES[skin];
  const ink = 0x2a1a22;
  const cape =
    c.accessory === 'crown_cape'
      ? makePart(scene, `cat_${skin}_cape`, [-30, -40, 12, 4], [0, 0], (p) => {
          p.fill(0xa81f3a).poly([
            [4, -32],
            [-4, -34],
            [-26, -10],
            [-26, -2],
            [-6, -2],
            [8, -18],
          ]);
          p.fill(0xffd24a).poly([
            [-26, -2],
            [-26, -6],
            [-6, -6],
            [-6, -2],
          ]);
        })
      : null;
  const tail = makePart(scene, `cat_${skin}_tail`, [-30, -46, 8, 6], [0, 0], (p) => {
    const pts: Array<readonly [number, number]> = [
      [0, 0],
      [-10, -4],
      [-17, -14],
      [-16, -26],
      [-10, -34],
    ];
    p.line(7, c.fur, 1).stroke(pts);
    p.line(7, c.furDark, 0.5).stroke([pts[2] ?? [0, 0], pts[3] ?? [0, 0]]);
    p.fill(c.tailTip).circle(-10, -34, 4.2);
    if (c.accessory === 'flame_tail') {
      p.fill(0xff7a2f).poly([
        [-16, -34],
        [-14, -46],
        [-10, -40],
        [-8, -50],
        [-4, -38],
        [-4, -32],
      ]);
      p.fill(0xffd24a).poly([
        [-13, -35],
        [-10, -43],
        [-8, -38],
        [-6, -45],
        [-6, -34],
      ]);
    }
  });
  tail.setPosition(-16, -8);
  const body = makePart(scene, `cat_${skin}_body`, [-30, -70, 32, 8], [0, 0], (p) => {
    // haunch + torso
    p.fill(c.fur).ellipse(-4, -17, 36, 32);
    p.fill(c.furDark).ellipse(-12, -9, 18, 20);
    p.fill(c.belly).ellipse(6, -14, 14, 20);
    // stripes
    p.line(2, c.furDark, 0.8)
      .seg([-14, -30], [-9, -24])
      .seg([-6, -33], [-2, -26])
      .seg([2, -33], [4, -27]);
    // paws
    p.fill(c.fur).ellipse(6, -3, 11, 8).ellipse(-12, -3, 13, 8);
    p.fill(c.belly).ellipse(9, -2, 6, 4);
    // head
    p.fill(c.fur).circle(11, -40, 13);
    p.fill(c.furDark, 0.6).ellipse(11, -46, 14, 5);
    p.fill(c.fur).tri([0, -47], [3, -64], [13, -50]).tri([11, -50], [20, -64], [24, -44]);
    p.fill(c.innerEar).tri([3, -50], [4, -59], [10, -51]).tri([14, -51], [19, -59], [21, -47]);
    p.fill(c.belly).ellipse(15, -35, 11, 8);
    p.fill(c.nose).tri([14, -39], [19, -39], [16.5, -36]);
    p.line(1.3, ink, 0.9).arcStroke(16.5, -35, 2.6, 0.2, Math.PI - 0.2);
    p.line(1, ink, 0.55)
      .seg([20, -36], [32, -39])
      .seg([20, -34], [32, -33])
      .seg([8, -36], [-1, -38]);
    if (c.accessory === 'crown_cape') {
      p.fill(0xffd24a).poly([
        [3, -51],
        [5, -62],
        [8, -55],
        [11, -64],
        [14, -55],
        [17, -62],
        [19, -51],
      ]);
      p.fill(0xff4d6a).circle(11, -56, 1.8);
    }
    if (c.accessory === 'snowflake_collar') {
      p.line(3, 0x6ac8ff, 1).arcStroke(10, -31, 11, 0.15, Math.PI - 0.15);
      p.line(1.4, 0xffffff, 1)
        .seg([10, -25], [10, -17])
        .seg([6, -21], [14, -21])
        .seg([7.2, -24], [12.8, -18])
        .seg([12.8, -24], [7.2, -18]);
    }
  });
  const eyesOpen = makePart(scene, `cat_${skin}_eyes_open`, [0, -48, 26, -30], [0, 0], (p) => {
    for (const x of [8, 18]) {
      p.fill(c.eye).ellipse(x, -40, 7, 8.5);
      p.fill(ink).ellipse(x + 0.6, -40, 2.4, 7);
      p.fill(0xffffff, 0.95).circle(x - 1, -42.5, 1.3);
    }
  });
  const eyesClosed = makePart(scene, `cat_${skin}_eyes_closed`, [0, -48, 26, -30], [0, 0], (p) => {
    p.line(1.8, ink, 0.95);
    for (const x of [8, 18]) p.arcStroke(x, -41, 3.4, 0.2, Math.PI - 0.2);
  });
  eyesClosed.setVisible(false);
  const aura = scene.add
    .image(0, -22, TEX.dot)
    .setTint(c.accent)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setScale(1.6, 1.8)
    .setAlpha(0)
    .setVisible(false);
  const parts = [cape, tail, body, eyesOpen, eyesClosed].filter(
    (x): x is Phaser.GameObjects.Image => x !== null,
  );
  const hop = scene.add.container(0, 0, parts);
  const root = scene.add.container(0, 0, [aura, hop]);
  return {
    root,
    hop,
    tail,
    body,
    eyesOpen,
    eyesClosed,
    aura,
    skin,
    powered: false,
    sad: false,
    lastActiveMs: nowMs,
    mood: 'awake',
    zzz: null,
    blinkOffset,
    purrUntil: 0,
  };
}

export function setCatPowered(rig: CatRig, on: boolean): void {
  rig.powered = on;
  rig.aura.setVisible(on);
  if (!on) rig.aura.setAlpha(0);
}

export function destroyCat(rig: CatRig): void {
  rig.zzz?.destroy();
  rig.root.destroy();
}

/** Per-frame idle: tail sway, breathing, blinking, sleeping. */
export function updateCat(rig: CatRig, timeMs: number, animate: boolean): void {
  const t = timeMs / 1000;
  const mood = catMood(timeMs - rig.lastActiveMs);
  if (mood !== rig.mood) {
    rig.mood = mood;
    if (mood === 'asleep') {
      rig.zzz ??= rig.root.scene.add
        .text(0, 0, 'z', {
          fontFamily: '"Lilita One", system-ui, sans-serif',
          fontSize: '18px',
          color: '#cfe4ff',
          stroke: '#1b1035',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(14);
    } else if (rig.zzz) {
      rig.zzz.destroy();
      rig.zzz = null;
    }
  }
  const asleep = rig.mood === 'asleep';
  const sleepy = rig.mood === 'sleepy';
  const sadOff = rig.sad ? 28 : 0;
  rig.tail.setAngle(
    sadOff + (animate ? Math.sin(t * (asleep ? 0.8 : rig.sad ? 0.9 : 2.4)) * (asleep ? 3 : 10) : 0),
  );
  const breathe = animate ? Math.sin(t * (asleep ? 1.2 : 2.2)) * 0.02 : 0;
  const crouch = asleep ? 0.84 : rig.sad ? 0.9 : 1;
  const purring = timeMs < rig.purrUntil;
  const purr = purring && animate ? Math.sin(t * 46) * 0.035 : 0;
  rig.body.setScale((1 + purr * 0.6) / 2, (crouch + breathe - purr) / 2);
  const headDy = (1 - crouch - breathe) * 40;
  rig.eyesOpen.setY(headDy);
  rig.eyesClosed.setY(headDy);
  const closed =
    purring ||
    asleep ||
    (sleepy && Math.sin(t * 1.6) > 0.2) ||
    (animate && isBlinking(timeMs, rig.blinkOffset));
  rig.eyesClosed.setVisible(closed);
  rig.eyesOpen.setVisible(!closed);
  if (rig.zzz) {
    const k = animate ? (t * 0.5) % 1 : 0.3;
    rig.zzz.setPosition(rig.root.x + rig.root.scaleX * (14 + k * 10), rig.root.y - 62 - k * 18);
    rig.zzz.setAlpha(1 - k).setText(k > 0.5 ? 'Z' : 'z');
  }
  if (rig.powered)
    rig.aura
      .setAlpha(animate ? 0.5 + 0.2 * Math.sin(t * 3) : 0.55)
      .setScale(1.6 + (animate ? 0.1 * Math.sin(t * 2) : 0), 1.8);
}

/** Plays a one-shot reaction (tweens + a few particles). Reduced motion: icon pop only. */
export function playCatReaction(
  scene: Phaser.Scene,
  fx: Fx,
  rig: CatRig,
  reaction: CatReaction,
  nowMs: number,
  reduced: boolean,
): void {
  rig.lastActiveMs = nowMs;
  const c = CAT_PALETTES[rig.skin];
  const x = rig.root.x;
  const y = rig.root.y;
  const icon = (text: string, color: string): void => {
    fx.float(x, y - 78, text, { color, size: 24, still: reduced, holdMs: 500 });
  };
  const hopTween = (height: number, times: number): void => {
    scene.tweens.add({
      targets: rig.hop,
      y: -height,
      scaleY: 1.1,
      duration: 160,
      yoyo: true,
      repeat: times - 1,
      ease: 'Quad.easeOut',
      onComplete: () => {
        rig.hop.setY(0).setScale(1);
      },
    });
  };
  switch (reaction) {
    case 'hiss': {
      icon('!', '#ff6a6a');
      if (reduced) return;
      scene.tweens.add({
        targets: rig.hop,
        scaleY: 1.22,
        scaleX: 0.9,
        angle: -6,
        duration: 140,
        yoyo: true,
        hold: 260,
        ease: 'Quad.easeOut',
        onComplete: () => {
          rig.hop.setScale(1).setAngle(0);
        },
      });
      fx.burst(x, y - 24, {
        tint: [c.furDark, c.fur],
        count: 7,
        speed: [20, 70],
        life: 420,
        scale: [0.5, 0.1],
        blend: 'NORMAL',
        angle: [-170, -10],
      });
      break;
    }
    case 'cheer': {
      icon('♥', '#ff8fc8');
      if (reduced) return;
      hopTween(14, 2);
      fx.burst(x, y - 46, {
        tex: TEX.heart,
        tint: [0xff7fb8, 0xffb3d9],
        count: 5,
        speed: [30, 80],
        life: 700,
        scale: [0.5, 0.1],
        gravity: -40,
        angle: [-150, -30],
        blend: 'NORMAL',
      });
      break;
    }
    case 'power_up': {
      icon('✦', '#ffd24a');
      if (reduced) return;
      hopTween(26, 2);
      fx.ring(x, y - 22, c.accent, 2.4, 600, { depth: 40 });
      fx.burst(x, y - 24, {
        tex: TEX.spark,
        tint: [c.accent, 0xffffff],
        count: 14,
        speed: [50, 150],
        life: 600,
        scale: [0.6, 0],
      });
      break;
    }
    case 'celebrate': {
      icon('★', '#ffd24a');
      if (reduced) return;
      hopTween(22, 4);
      fx.burst(x, y - 60, {
        tex: TEX.spark,
        tint: [0xffd24a, 0xff7ab8, 0x7fd0ff, 0xffffff],
        count: 16,
        speed: [80, 220],
        life: 900,
        scale: [0.7, 0],
        gravity: 200,
      });
      break;
    }
    case 'sad': {
      rig.sad = true;
      icon('…', '#9fb4ff');
      if (reduced) return;
      fx.burst(x + rig.root.scaleX * 12, y - 36, {
        tex: TEX.drop,
        tint: 0x7fc8ff,
        count: 3,
        speed: [5, 25],
        life: 700,
        scale: [0.6, 0.3],
        gravity: 260,
        angle: [60, 120],
        blend: 'NORMAL',
      });
      break;
    }
  }
}
