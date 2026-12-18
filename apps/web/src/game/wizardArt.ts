/**
 * Code-drawn wizards. Every body part is drawn once into a texture (supersampled 2x) and assembled
 * from Images so that parts can animate separately (breathing, sway, blink, arm raise) and be tinted
 * (white hurt flash, frozen blue, KO grey). Each character has its own hat, staff, trim and accessory.
 */
import Phaser from 'phaser';
import type { CharacterId } from '@golu/combat-engine';
import { CHARACTER_DISPLAY } from '@golu/shared';
import { TEX } from './fx';
import { hex, shade } from './fxMath';
import { Pen, type Pt } from './pen';

const S = 2;
const SKIN = 0xffd9b8;
const WOOD = 0x7a4b24;

export const ORB_COLORS: Readonly<Record<CharacterId, number>> = {
  pyromancer: 0xff7a2f,
  frost_witch: 0x9be7ff,
  stormcaller: 0xffe14d,
  necromancer: 0x7dff9a,
  earth_guardian: 0x9be36a,
  shadow_mage: 0xc06bff,
};

interface Palette {
  main: number;
  accent: number;
  dark: number;
  light: number;
}

interface PartDef {
  key: string;
  bounds: readonly [number, number, number, number];
  pivot: Pt;
  draw: (p: Pen, c: Palette) => void;
}

function palette(id: CharacterId): Palette {
  const d = CHARACTER_DISPLAY[id];
  const main = hex(d.color);
  return { main, accent: hex(d.accent), dark: shade(main, 0.6), light: shade(main, 1.25) };
}

// ------------------------------------------------------------------ part drawings

function drawRobe(id: CharacterId): PartDef['draw'] {
  return (p, c) => {
    const body: Pt[] = [
      [-24, -90],
      [24, -90],
      [32, -60],
      [56, -2],
      [32, 3],
      [0, -2],
      [-32, 3],
      [-56, -2],
      [-32, -60],
    ];
    p.fill(c.main).poly(body);
    p.fill(c.dark).poly([
      [6, -90],
      [24, -90],
      [32, -60],
      [56, -2],
      [32, 3],
      [0, -2],
      [10, -40],
    ]);
    p.fill(c.light, 0.5).poly([
      [-22, -88],
      [-12, -88],
      [-34, -4],
      [-50, -4],
      [-30, -58],
    ]);
    // belt + buckle
    p.fill(c.accent).rect(-31, -52, 62, 7);
    p.fill(shade(c.accent, 0.7)).circle(0, -48.5, 6);
    p.fill(c.accent).circle(0, -48.5, 4);
    // hem trim
    p.line(5, c.accent, 1).stroke([
      [-55, -3],
      [-32, 2],
      [0, -3],
      [32, 2],
      [55, -3],
    ]);
    switch (id) {
      case 'pyromancer':
        for (let i = -3; i <= 3; i += 1) {
          p.fill(0xff7a2f).tri([i * 15 - 7, -3], [i * 15 + 7, -3], [i * 15, -19 - (i % 2 ? 4 : 0)]);
          p.fill(0xffe08a).tri([i * 15 - 3, -3], [i * 15 + 3, -3], [i * 15, -11]);
        }
        p.fill(0xff7a2f).tri([-8, -80], [8, -80], [0, -62]);
        p.fill(0xffe08a).tri([-4, -77], [4, -77], [0, -67]);
        break;
      case 'frost_witch':
        p.fill(0xffffff);
        for (let i = -3; i <= 3; i += 1) p.circle(i * 15, 1, 7);
        p.fill(0xffffff, 0.95).ellipse(0, -88, 54, 16).circle(-24, -86, 9).circle(24, -86, 9);
        p.fill(0xe0f7ff);
        for (const [x, y] of [
          [-14, -36],
          [12, -30],
          [-22, -18],
          [20, -14],
          [2, -66],
        ] as const)
          p.circle(x, y, 2.6);
        break;
      case 'stormcaller':
        p.line(4, c.accent, 1).stroke([
          [-20, -86],
          [-6, -70],
          [-14, -66],
          [2, -50],
        ]);
        p.line(3, 0xffe14d, 1).stroke([
          [-52, -8],
          [-40, -18],
          [-34, -6],
          [-22, -16],
          [-14, -4],
        ]);
        p.fill(0xffe14d).poly([
          [10, -82],
          [20, -82],
          [14, -70],
          [22, -70],
          [10, -54],
          [13, -68],
          [6, -68],
        ]);
        break;
      case 'necromancer':
        p.fill(shade(c.main, 0.4));
        for (let i = -3; i <= 3; i += 1)
          p.tri([i * 16 - 8, -3], [i * 16 + 8, -3], [i * 16, 12 + (i % 2) * 4]);
        p.fill(0xf4f1e6).circle(0, -48.5, 7);
        p.fill(0x2b1a3d).circle(-2.5, -49, 1.8).circle(2.5, -49, 1.8);
        p.line(2, 0xc9c4b0, 0.8);
        for (let i = 0; i < 3; i += 1) p.seg([-12, -80 + i * 9], [12, -80 + i * 9]);
        break;
      case 'earth_guardian':
        p.fill(0x8a8a82).circle(-30, -84, 13).circle(30, -84, 13);
        p.fill(0xb5b5aa).circle(-32, -87, 5).circle(28, -87, 5);
        p.fill(0x90be6d)
          .tri([-44, -40], [-30, -44], [-36, -28])
          .tri([40, -20], [50, -30], [48, -12]);
        p.fill(0x90be6d).circle(0, -48.5, 3.5);
        p.line(3, 0x5c8a3a, 1).stroke([
          [-40, -10],
          [-26, -22],
          [-12, -10],
        ]);
        break;
      case 'shadow_mage':
        p.fill(0xfff1b8).circle(0, -70, 12);
        p.fill(c.main).circle(6, -73, 11);
        p.fill(0xfff1b8);
        for (const [x, y] of [
          [-26, -30],
          [24, -20],
          [-12, -14],
          [14, -38],
        ] as const)
          p.tri([x, y - 4], [x + 3, y], [x - 3, y]).tri([x, y + 4], [x + 3, y], [x - 3, y]);
        break;
    }
  };
}

function drawHead(id: CharacterId): PartDef['draw'] {
  return (p, c) => {
    if (id === 'frost_witch') {
      p.fill(0xdff3ff).ellipse(0, 6, 56, 54);
      p.fill(0xbfe7ff).ellipse(-22, 20, 12, 36).ellipse(22, 20, 12, 36);
    }
    if (id === 'shadow_mage') p.fill(c.accent).ellipse(-23, 8, 12, 34);
    if (id === 'necromancer') p.fill(0x2b1a3d).circle(0, 2, 26);
    p.fill(id === 'necromancer' ? 0xd7e6d2 : SKIN).circle(0, 0, 22);
    if (id === 'earth_guardian') {
      p.fill(0x7a5632).poly([
        [-21, 4],
        [21, 4],
        [18, 24],
        [0, 34],
        [-18, 24],
      ]);
      p.fill(SKIN).ellipse(0, 4, 20, 12);
    }
    p.fill(0xff9bb0, id === 'necromancer' ? 0.25 : 0.65)
      .circle(-14, 6, 4.2)
      .circle(14, 6, 4.2);
    p.fill(0xe9b894).circle(0, 3, 3.4);
    p.line(2, 0x5a3a3a, 1).arcStroke(0, 8, 7, 0.3, Math.PI - 0.3);
  };
}

function drawEyes(closed: boolean): PartDef['draw'] {
  return (p) => {
    if (closed) {
      p.line(2.2, 0x3b2a2a, 1)
        .arcStroke(-8, -3, 4, 0.1, Math.PI - 0.1)
        .arcStroke(8, -3, 4, 0.1, Math.PI - 0.1);
    } else {
      p.fill(0xffffff).circle(-8, 0, 5).circle(8, 0, 5);
      p.fill(0x2a1c2c).circle(-7, 0.5, 3.4).circle(9, 0.5, 3.4);
      p.fill(0xffffff).circle(-6, -1, 1.2).circle(10, -1, 1.2);
    }
  };
}

function drawHat(id: CharacterId): PartDef['draw'] {
  return (p, c) => {
    const brim = (w: number, h = 14): void => {
      p.fill(c.dark).ellipse(0, 0, w, h);
      p.fill(shade(c.dark, 1.2)).ellipse(0, -2, w - 10, h - 6);
    };
    switch (id) {
      case 'pyromancer':
        brim(86);
        p.fill(c.dark).poly([
          [-28, -2],
          [28, -2],
          [22, -38],
          [36, -60],
          [10, -52],
          [-8, -64],
        ]);
        p.fill(c.main).poly([
          [-24, -4],
          [8, -4],
          [12, -40],
          [-6, -58],
        ]);
        p.fill(c.accent).rect(-27, -12, 54, 7);
        p.fill(0xff7a2f).tri([-6, -10], [6, -10], [0, -26]);
        p.fill(0xffe08a).tri([-3, -10], [3, -10], [0, -19]);
        break;
      case 'frost_witch':
        brim(96, 16);
        p.fill(c.dark).poly([
          [-30, -2],
          [30, -2],
          [14, -46],
          [38, -64],
          [24, -74],
          [-10, -58],
        ]);
        p.fill(c.main).poly([
          [-26, -4],
          [4, -4],
          [8, -44],
          [-8, -56],
        ]);
        p.fill(0xffffff).ellipse(0, -2, 76, 12);
        p.circle(31, -72, 9).circle(24, -74, 5);
        p.fill(0xe0f7ff).circle(-12, -22, 2.5).circle(6, -36, 2.5);
        break;
      case 'stormcaller':
        brim(80);
        p.fill(c.dark).poly([
          [-26, -2],
          [26, -2],
          [4, -86],
          [-2, -86],
        ]);
        p.fill(c.main).poly([
          [-22, -4],
          [6, -4],
          [2, -80],
        ]);
        p.line(4, c.accent, 1).stroke([
          [-22, -16],
          [-10, -24],
          [-2, -14],
          [10, -24],
          [20, -14],
        ]);
        p.fill(0xffffff).tri([20, -8], [42, -38], [28, -4]);
        p.fill(c.accent).tri([22, -10], [38, -32], [28, -6]);
        break;
      case 'necromancer':
        p.fill(0x2b1a3d).poly([
          [-34, 8],
          [-28, -22],
          [-10, -48],
          [0, -60],
          [10, -48],
          [28, -22],
          [34, 8],
        ]);
        p.fill(c.main).poly([
          [-30, 6],
          [-24, -20],
          [-8, -44],
          [0, -54],
          [8, -44],
          [24, -20],
          [30, 6],
          [0, 14],
        ]);
        p.fill(0xf4f1e6)
          .tri([-26, -26], [-34, -50], [-14, -40])
          .tri([26, -26], [34, -50], [14, -40]);
        p.fill(c.accent).circle(0, -26, 5);
        break;
      case 'earth_guardian':
        p.fill(shade(c.main, 0.7)).ellipse(0, -2, 72, 18);
        p.fill(c.main).poly([
          [-32, -2],
          [-26, -26],
          [0, -36],
          [26, -26],
          [32, -2],
        ]);
        p.fill(0xe8e4d4)
          .tri([-30, -18], [-46, -44], [-18, -28])
          .tri([30, -18], [46, -44], [18, -28]);
        p.fill(0x90be6d).tri([-4, -34], [-14, -56], [2, -38]).tri([2, -36], [18, -56], [8, -32]);
        p.fill(c.accent).circle(0, -18, 5);
        break;
      case 'shadow_mage':
        brim(92);
        p.fill(c.dark).poly([
          [-28, -2],
          [28, -2],
          [20, -40],
          [-4, -62],
          [-36, -66],
          [-44, -52],
          [-16, -48],
          [-10, -24],
        ]);
        p.fill(c.main).poly([
          [-24, -4],
          [8, -4],
          [2, -38],
          [-26, -58],
          [-34, -54],
        ]);
        p.fill(c.accent).rect(-27, -12, 54, 6);
        p.fill(0xfff1b8).circle(-40, -58, 9);
        p.fill(c.dark).circle(-36, -60, 8);
        p.fill(0xfff1b8).tri([10, -30], [14, -24], [6, -24]).tri([10, -20], [14, -24], [6, -24]);
        break;
    }
  };
}

function drawArmBack(p: Pen, c: Palette): void {
  p.fill(shade(c.main, 0.8)).poly([
    [-9, 0],
    [9, 0],
    [13, 30],
    [-9, 34],
  ]);
  p.fill(c.accent).rect(-10, 26, 22, 5);
  p.fill(SKIN).circle(1, 38, 6.5);
}

function drawArmFront(p: Pen, c: Palette): void {
  // from the shoulder (0,0) forward and down to the hand at (30,22)
  p.fill(c.main).poly([
    [-8, -8],
    [10, -10],
    [38, 12],
    [26, 28],
    [-6, 8],
  ]);
  p.fill(c.dark, 0.7).poly([
    [10, -10],
    [38, 12],
    [26, 28],
    [14, 18],
  ]);
  p.fill(c.accent).poly([
    [28, 4],
    [38, 12],
    [26, 28],
    [20, 20],
  ]);
  p.fill(SKIN).circle(31, 23, 7);
}

function drawStaff(id: CharacterId): PartDef['draw'] {
  return (p, c) => {
    const bone = id === 'necromancer';
    p.line(6, bone ? 0x4b3a5a : WOOD, 1).seg([0, 62], [0, -78]);
    p.line(2, bone ? 0x6d5a80 : 0xa66e3a, 0.8).seg([-1.5, 60], [-1.5, -76]);
    switch (id) {
      case 'pyromancer':
        p.line(5, 0x4a2a14, 1)
          .arcStroke(-10, -88, 16, -0.4, 1.6)
          .arcStroke(10, -88, 16, Math.PI - 1.6, Math.PI + 0.4);
        p.fill(0xff7a2f)
          .tri([-8, -104], [-2, -122], [4, -104])
          .tri([2, -104], [8, -126], [13, -104]);
        p.fill(0xffe08a).tri([-4, -104], [-1, -114], [2, -104]);
        break;
      case 'frost_witch':
        p.fill(0xcfeeff).poly([
          [0, -78],
          [10, -96],
          [0, -122],
          [-10, -96],
        ]);
        p.fill(0x9be7ff)
          .poly([
            [0, -78],
            [-18, -98],
            [-30, -92],
            [-10, -84],
          ])
          .poly([
            [0, -78],
            [18, -98],
            [30, -92],
            [10, -84],
          ]);
        p.fill(0xffffff, 0.8).poly([
          [0, -80],
          [4, -96],
          [0, -112],
          [-3, -96],
        ]);
        break;
      case 'stormcaller':
        p.line(5, c.accent, 1).stroke([
          [-14, -76],
          [-24, -96],
          [-12, -100],
          [-20, -122],
        ]);
        p.line(5, c.accent, 1).stroke([
          [14, -76],
          [24, -96],
          [12, -100],
          [20, -122],
        ]);
        p.line(2, 0xffffff, 0.9).stroke([
          [-14, -76],
          [-24, -96],
          [-12, -100],
          [-20, -122],
        ]);
        break;
      case 'necromancer':
        p.fill(0xf4f1e6).circle(0, -86, 12).rect(-6, -78, 12, 8);
        p.fill(0x2b1a3d)
          .circle(-4.5, -87, 3.2)
          .circle(4.5, -87, 3.2)
          .tri([-2, -82], [2, -82], [0, -78]);
        p.fill(0xf4f1e6)
          .tri([-12, -92], [-22, -116], [-6, -100])
          .tri([12, -92], [22, -116], [6, -100]);
        break;
      case 'earth_guardian':
        p.fill(0x5a3a1c);
        p.tri([-4, -74], [-22, -100], [-12, -80]).tri([4, -74], [22, -100], [12, -80]);
        p.tri([-2, -76], [-8, -112], [2, -80]).tri([2, -76], [8, -112], [-2, -80]);
        p.fill(0x90be6d)
          .tri([-14, -64], [-26, -70], [-16, -56])
          .tri([14, -58], [26, -66], [16, -50]);
        break;
      case 'shadow_mage':
        p.line(6, 0x3a2a5a, 1).arcStroke(0, -96, 22, 0.9, Math.PI * 2 - 0.9 + 0.0);
        p.line(3, 0x8c6ad0, 0.9).arcStroke(0, -96, 22, 1.0, Math.PI * 2 - 1.0);
        p.fill(0xfff1b8)
          .tri([24, -120], [28, -114], [20, -114])
          .tri([24, -108], [28, -114], [20, -114]);
        break;
    }
  };
}

function drawOrb(p: Pen): void {
  p.fill(0xffffff, 0.35).circle(14, 14, 14);
  p.fill(0xffffff, 1).circle(14, 14, 10);
  p.fill(0xcfcfcf, 0.7).circle(16, 16, 6);
  p.fill(0xffffff, 1).circle(11, 10, 3.4);
}

// ------------------------------------------------------------------ rig

export interface WizardRig {
  root: Phaser.GameObjects.Container;
  fx: Phaser.GameObjects.Container;
  tintables: Phaser.GameObjects.Image[];
  robe: Phaser.GameObjects.Image;
  headG: Phaser.GameObjects.Container;
  hat: Phaser.GameObjects.Image;
  eyesOpen: Phaser.GameObjects.Image;
  eyesClosed: Phaser.GameObjects.Image;
  armBack: Phaser.GameObjects.Image;
  armFrontPose: Phaser.GameObjects.Container;
  armFront: Phaser.GameObjects.Image;
  staffG: Phaser.GameObjects.Container;
  orbGlow: Phaser.GameObjects.Image;
  orbCore: Phaser.GameObjects.Image;
  orbColor: number;
  idlePhase: number;
  nextBlink: number;
  blinkUntil: number;
}

/** Draws a part once into a 2x texture (cached by key) and returns an Image with the pivot set. */
export function makePart(
  scene: Phaser.Scene,
  key: string,
  bounds: readonly [number, number, number, number],
  pivot: Pt,
  draw: (p: Pen) => void,
): Phaser.GameObjects.Image {
  const [x0, y0, x1, y1] = bounds;
  if (!scene.textures.exists(key)) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    draw(new Pen(g, S, x0, y0));
    g.generateTexture(key, (x1 - x0) * S, (y1 - y0) * S);
    g.destroy();
  }
  return scene.add
    .image(0, 0, key)
    .setOrigin((pivot[0] - x0) / (x1 - x0), (pivot[1] - y0) / (y1 - y0))
    .setScale(1 / S);
}

function part(scene: Phaser.Scene, def: PartDef, c: Palette): Phaser.GameObjects.Image {
  return makePart(scene, def.key, def.bounds, def.pivot, (p) => {
    def.draw(p, c);
  });
}

/** Orb position, relative to the feet, when the pose is neutral (used for first-frame VFX). */
export const ORB_REST = { x: 52, y: -152 } as const;

export function buildWizard(scene: Phaser.Scene, id: CharacterId): WizardRig {
  const c = palette(id);
  const k = (n: string): string => `wz_${id}_${n}`;
  const robe = part(
    scene,
    { key: k('robe'), bounds: [-62, -104, 62, 10], pivot: [0, 0], draw: drawRobe(id) },
    c,
  );
  const head = part(
    scene,
    { key: k('head'), bounds: [-32, -30, 32, 40], pivot: [0, 0], draw: drawHead(id) },
    c,
  );
  const eyesOpen = part(
    scene,
    { key: k('eyes'), bounds: [-16, -8, 16, 8], pivot: [0, 0], draw: drawEyes(false) },
    c,
  );
  const eyesClosed = part(
    scene,
    { key: k('eyesc'), bounds: [-16, -10, 16, 6], pivot: [0, 0], draw: drawEyes(true) },
    c,
  ).setVisible(false);
  const hat = part(
    scene,
    { key: k('hat'), bounds: [-52, -92, 52, 22], pivot: [0, 0], draw: drawHat(id) },
    c,
  );
  const armBack = part(
    scene,
    {
      key: k('armb'),
      bounds: [-16, -4, 16, 48],
      pivot: [0, 0],
      draw: (p) => {
        drawArmBack(p, c);
      },
    },
    c,
  );
  const armFront = part(
    scene,
    {
      key: k('armf'),
      bounds: [-12, -14, 42, 34],
      pivot: [0, 0],
      draw: (p) => {
        drawArmFront(p, c);
      },
    },
    c,
  );
  const staff = part(
    scene,
    { key: k('staff'), bounds: [-34, -132, 34, 66], pivot: [0, 0], draw: drawStaff(id) },
    c,
  );
  const orbColor = ORB_COLORS[id];
  const orbCore = part(
    scene,
    { key: 'wz_orb', bounds: [0, 0, 28, 28], pivot: [14, 14], draw: drawOrb },
    c,
  )
    .setTint(orbColor)
    .setPosition(0, -98);
  const orbGlow = scene.add
    .image(0, -98, TEX.dot)
    .setTint(orbColor)
    .setBlendMode(Phaser.BlendModes.ADD)
    .setScale(1.1)
    .setAlpha(0.8);

  const shadow = scene.add.image(0, 3, TEX.dot).setTint(0x000000).setScale(2.4, 0.4).setAlpha(0.5);

  const armBackPose = scene.add.container(-22, -78, [armBack]);
  const staffG = scene.add.container(30, 22, [staff, orbGlow, orbCore]);
  const armFrontPose = scene.add.container(22, -78, [armFront, staffG]);
  hat.setPosition(0, -16);
  const headG = scene.add.container(0, -112, [
    head,
    eyesOpen.setPosition(0, -2),
    eyesClosed.setPosition(0, -2),
    hat,
  ]);
  const fx = scene.add.container(0, 0, [armBackPose, robe, headG, armFrontPose]);
  const root = scene.add.container(0, 0, [shadow, fx]);
  return {
    root,
    fx,
    tintables: [robe, head, eyesOpen, eyesClosed, hat, armBack, armFront, staff, orbCore],
    robe,
    headG,
    hat,
    eyesOpen,
    eyesClosed,
    armBack,
    armFrontPose,
    armFront,
    staffG,
    orbGlow,
    orbCore,
    orbColor,
    idlePhase: Phaser.Math.FloatBetween(0, 6),
    nextBlink: 1500,
    blinkUntil: 0,
  };
}

/** Idle breathing, robe/hat sway, blink and orb pulse. Neutral pose when `animate` is false. */
export function updateWizardIdle(rig: WizardRig, timeMs: number, animate: boolean): void {
  const t = timeMs / 1000 + rig.idlePhase;
  if (!animate) {
    rig.robe.setScale(1 / S, 1 / S).setAngle(0);
    rig.headG.y = -112;
    rig.hat.setAngle(0);
    rig.armBack.setAngle(0);
    rig.armFront.setAngle(0);
    rig.orbGlow.setScale(1.1).setAlpha(0.8);
    rig.eyesOpen.setVisible(true);
    rig.eyesClosed.setVisible(false);
    return;
  }
  const breath = Math.sin(t * 2.1);
  rig.robe.setScale(1 / S, (1 + breath * 0.018) / S).setAngle(Math.sin(t * 1.3) * 1.2);
  rig.headG.y = -112 - breath * 1.6;
  rig.hat.setAngle(Math.sin(t * 1.7 + 1) * 3.2);
  rig.armBack.setAngle(Math.sin(t * 1.3 + 0.5) * 3);
  rig.armFront.setAngle(Math.sin(t * 1.5) * 1.5);
  const pulse = 0.5 + 0.5 * Math.sin(t * 3.1);
  rig.orbGlow.setScale(1 + pulse * 0.35).setAlpha(0.6 + pulse * 0.35);
  if (timeMs >= rig.nextBlink) {
    rig.blinkUntil = timeMs + 130;
    rig.nextBlink = timeMs + 2200 + Phaser.Math.Between(0, 2600);
  }
  const blinking = timeMs < rig.blinkUntil;
  rig.eyesOpen.setVisible(!blinking);
  rig.eyesClosed.setVisible(blinking);
}

export function tintWizard(rig: WizardRig, tint: number | null, fill = false): void {
  for (const img of rig.tintables) {
    if (tint === null) img.clearTint();
    else if (fill) img.setTintFill(tint);
    else img.setTint(tint);
  }
  if (tint === null) rig.orbCore.setTint(rig.orbColor);
}

export function orbWorldPoint(rig: WizardRig): { x: number; y: number } {
  const m = rig.orbCore.getWorldTransformMatrix();
  return { x: m.tx, y: m.ty };
}
