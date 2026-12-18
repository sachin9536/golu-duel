/** Spell cards for the VS-style reveal: a drawn sigil per action, element-coloured frame, card back. */
import type Phaser from 'phaser';
import type { ActionId } from '@golu/combat-engine';
import { ACTION_DISPLAY } from '@golu/shared';
import { elementOf, type VisualElement } from './choreography';
import { DISPLAY_FONT } from './fx';
import { hex, shade } from './fxMath';
import { Pen, type Pt } from './pen';

export const CARD_W = 124;
export const CARD_H = 172;

function sigilFor(p: Pen, id: ActionId, element: VisualElement, color: number): void {
  const light = shade(color, 1.5);
  const dark = shade(color, 0.55);
  switch (id) {
    case 'stone_wall':
    case 'mountain_guard':
    case 'lallu_defence': {
      const gold = id === 'lallu_defence';
      p.fill(gold ? 0xffd24a : color).poly([
        [0, -40],
        [34, -26],
        [30, 12],
        [0, 40],
        [-30, 12],
        [-34, -26],
      ]);
      p.fill(gold ? 0xfff3b0 : light, 0.8).poly([
        [0, -32],
        [26, -21],
        [23, 8],
        [0, 32],
      ]);
      p.line(3, dark, 1).stroke(
        [
          [0, -40],
          [34, -26],
          [30, 12],
          [0, 40],
          [-30, 12],
          [-34, -26],
        ],
        true,
      );
      return;
    }
    case 'dodge':
      p.line(6, light, 1).arcStroke(0, 0, 26, 0.4, 4.6).arcStroke(0, 0, 14, 1.2, 5.2);
      p.fill(light).tri([20, -22], [36, -8], [14, -6]);
      return;
    case 'counterspell':
      p.line(4, light, 1).ring(0, 0, 32);
      p.ring(0, 0, 22);
      p.stroke(
        [
          [0, -32],
          [28, 16],
          [-28, 16],
        ],
        true,
      );
      p.fill(light).circle(0, 0, 6);
      return;
    case 'billi_summon':
      p.fill(0xffb3d9)
        .circle(0, 6, 26)
        .tri([-24, -8], [-20, -36], [-4, -20])
        .tri([24, -8], [20, -36], [4, -20]);
      p.fill(0x3b2a2a).circle(-10, 2, 3.5).circle(10, 2, 3.5);
      p.fill(0xff4d8d).tri([-4, 10], [4, 10], [0, 15]);
      p.line(2, 0x3b2a2a, 0.9)
        .seg([14, 12], [32, 8])
        .seg([14, 16], [32, 18])
        .seg([-14, 12], [-32, 8])
        .seg([-14, 16], [-32, 18]);
      return;
    case 'khushi_steal':
      p.fill(0xb8860b).circle(-10, 8, 20).circle(14, -6, 20);
      p.fill(0xffcf3f).circle(-10, 8, 16).circle(14, -6, 16);
      p.fill(0xfff3b0).circle(-14, 4, 5).circle(10, -10, 5);
      return;
    case 'banka_yadav':
      p.fill(0xff2e63).poly([
        [0, -44],
        [10, -14],
        [42, -22],
        [18, 0],
        [40, 26],
        [8, 14],
        [0, 44],
        [-8, 14],
        [-40, 26],
        [-18, 0],
        [-42, -22],
        [-10, -14],
      ]);
      p.fill(0xffd1e0).circle(0, 0, 11);
      return;
    default:
      break;
  }
  switch (element) {
    case 'fire':
      p.fill(color).poly([
        [0, -44],
        [22, -12],
        [30, 14],
        [14, 38],
        [-14, 38],
        [-30, 14],
        [-20, -10],
        [-8, -2],
      ]);
      p.fill(0xffe08a).poly([
        [0, -10],
        [14, 12],
        [8, 32],
        [-8, 32],
        [-14, 12],
      ]);
      return;
    case 'water':
      p.fill(color).circle(0, 14, 26).tri([0, -42], [-25, 8], [25, 8]);
      p.fill(0xffffff, 0.6).circle(-10, 10, 7);
      return;
    case 'ice':
      p.line(5, 0xe0f7ff, 1);
      for (let i = 0; i < 3; i += 1) {
        const a = (i * Math.PI) / 3;
        p.seg([Math.cos(a) * 38, Math.sin(a) * 38], [-Math.cos(a) * 38, -Math.sin(a) * 38]);
      }
      p.fill(color).poly([
        [0, -22],
        [10, 0],
        [0, 22],
        [-10, 0],
      ]);
      return;
    case 'lightning':
      p.fill(0xffe14d).poly([
        [10, -44],
        [-22, 4],
        [-2, 4],
        [-12, 44],
        [24, -8],
        [2, -8],
      ]);
      p.fill(0xffffff, 0.7).poly([
        [8, -34],
        [-10, 0],
        [2, 0],
        [-4, 26],
        [14, -4],
        [4, -4],
      ]);
      return;
    case 'shadow': {
      p.fill(dark).circle(0, 0, 34);
      p.line(5, light, 1).arcStroke(0, 0, 22, 0, 4.6).arcStroke(0, 0, 11, 2, 6.4);
      p.fill(light).circle(0, 0, 5);
      return;
    }
    case 'earth': {
      const rock: Pt[] = [
        [-30, 26],
        [-34, -4],
        [-12, -34],
        [20, -30],
        [36, 0],
        [28, 28],
      ];
      p.fill(color).poly(rock);
      p.fill(light, 0.8).poly([
        [-12, -34],
        [20, -30],
        [6, -8],
        [-14, -12],
      ]);
      p.line(3, dark, 1).stroke(rock, true);
      return;
    }
    case 'coins':
      p.fill(0xffcf3f).circle(0, 0, 30);
      p.fill(0xfff3b0).circle(-8, -8, 8);
      return;
    case 'arcane':
      p.fill(color).circle(0, 0, 28);
      p.fill(light).circle(0, 0, 14);
      return;
  }
}

export interface SpellCard {
  container: Phaser.GameObjects.Container;
  back: Phaser.GameObjects.Container;
  front: Phaser.GameObjects.Container;
}

function gfx(scene: Phaser.Scene): { g: Phaser.GameObjects.Graphics; p: Pen } {
  const g = scene.add.graphics();
  return { g, p: new Pen(g) };
}

export function buildSpellCard(scene: Phaser.Scene, id: ActionId): SpellCard {
  const display = ACTION_DISPLAY[id];
  const color = hex(display.color);
  const element = elementOf(id);

  // back
  const b = gfx(scene);
  b.p.fill(0x120a30).rrect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
  b.p.line(4, 0xffd24a, 1).rrectStroke(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
  b.p
    .line(2, 0x8d6cff, 1)
    .rrectStroke(-CARD_W / 2 + 8, -CARD_H / 2 + 8, CARD_W - 16, CARD_H - 16, 10);
  b.p.line(3, 0xb79cff, 1).ring(0, 0, 34).ring(0, 0, 22);
  b.p
    .fill(0xb79cff)
    .tri([0, -22], [19, 11], [-19, 11])
    .fill(0x120a30)
    .tri([0, 18], [-19, -11], [19, -11]);
  b.p.fill(0xffd24a).circle(0, 0, 5);
  const back = scene.add.container(0, 0, [b.g]);

  // front
  const f = gfx(scene);
  f.p.fill(shade(color, 0.45)).rrect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 14);
  f.p.line(6, color, 1).rrectStroke(-CARD_W / 2 + 1, -CARD_H / 2 + 1, CARD_W - 2, CARD_H - 2, 14);
  f.p
    .line(2, 0xfff3b0, 0.9)
    .rrectStroke(-CARD_W / 2 + 7, -CARD_H / 2 + 7, CARD_W - 14, CARD_H - 14, 9);
  f.p.fill(0x160c34).rrect(-CARD_W / 2 + 11, -CARD_H / 2 + 11, CARD_W - 22, 102, 8);
  f.p.fill(color, 0.22).circle(0, -CARD_H / 2 + 62, 46);
  const art = gfx(scene);
  sigilFor(art.p, id, element, color);
  art.g.setPosition(0, -CARD_H / 2 + 62);
  const name = scene.add
    .text(0, CARD_H / 2 - 29, display.name, {
      fontFamily: DISPLAY_FONT,
      fontSize: '17px',
      color: '#ffffff',
      stroke: '#1b1035',
      strokeThickness: 4,
      align: 'center',
      wordWrap: { width: CARD_W - 18 },
    })
    .setOrigin(0.5);
  const front = scene.add.container(0, 0, [f.g, art.g, name]).setVisible(false);

  const container = scene.add.container(0, 0, [back, front]);
  return { container, back, front };
}
