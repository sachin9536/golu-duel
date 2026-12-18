import { describe, expect, it } from 'vitest';
import {
  ParticleBudget,
  SAFE_X_MAX,
  SAFE_X_MIN,
  clampToSafeX,
  TimeBudget,
  hex,
  hitStopMs,
  mix,
  punchZoom,
  shade,
  shakeDurationMs,
  shakeIntensity,
} from '../src/game/fxMath';
import { Pen, type PenTarget } from '../src/game/pen';

describe('fxMath', () => {
  it('parses and shades colours', () => {
    expect(hex('#ff6a3d')).toBe(0xff6a3d);
    expect(shade(0x808080, 0.5)).toBe(0x404040);
    expect(shade(0xf0f0f0, 2)).toBe(0xffffff);
    expect(mix(0x000000, 0xffffff, 0.5)).toBe(0x808080);
  });

  it('scales shake, punch-zoom and hit-stop with damage (60-90 ms)', () => {
    expect(shakeIntensity(0, false)).toBe(0);
    expect(shakeIntensity(30, false)).toBeGreaterThan(shakeIntensity(5, false));
    expect(shakeIntensity(36, true)).toBeGreaterThan(shakeIntensity(30, false));
    expect(shakeDurationMs(0, false)).toBe(0);
    expect(punchZoom(0, false)).toBe(0);
    expect(punchZoom(20, true)).toBeGreaterThan(punchZoom(20, false));
    expect(hitStopMs(0, false)).toBe(0);
    for (const dmg of [1, 8, 20]) {
      expect(hitStopMs(dmg, false)).toBeGreaterThanOrEqual(60);
      expect(hitStopMs(dmg, false)).toBeLessThanOrEqual(90);
    }
    expect(hitStopMs(36, true)).toBe(90);
  });

  it('caps live particles at 150 and frees them after their lifespan', () => {
    const b = new ParticleBudget(150);
    expect(b.reserve(100, 500, 0)).toBe(100);
    expect(b.reserve(100, 500, 10)).toBe(50);
    expect(b.reserve(10, 500, 20)).toBe(0);
    expect(b.live(20)).toBe(150);
    expect(b.reserve(40, 500, 600)).toBe(40);
    expect(b.live(600)).toBe(40);
    b.clear();
    expect(b.live(600)).toBe(0);
  });

  it('spends a bounded reduced-motion time budget', () => {
    const t = new TimeBudget(300);
    expect(t.take(120)).toBe(120);
    expect(t.take(120)).toBe(120);
    expect(t.take(120)).toBe(60);
    expect(t.take(120)).toBe(0);
  });
});

describe('Pen', () => {
  it('multiplies by the supersampling factor and shifts by the origin', () => {
    const calls: Array<[string, ...Array<number | boolean | undefined>]> = [];
    const rec =
      (name: string) =>
      (...args: Array<number | boolean | undefined>): undefined => {
        calls.push([name, ...args]);
        return undefined;
      };
    const target: PenTarget = {
      fillStyle: rec('fillStyle'),
      lineStyle: rec('lineStyle'),
      fillCircle: rec('fillCircle'),
      strokeCircle: rec('strokeCircle'),
      fillEllipse: rec('fillEllipse'),
      fillRect: rec('fillRect'),
      fillRoundedRect: rec('fillRoundedRect'),
      strokeRoundedRect: rec('strokeRoundedRect'),
      fillTriangle: rec('fillTriangle'),
      lineBetween: rec('lineBetween'),
      beginPath: rec('beginPath'),
      closePath: rec('closePath'),
      moveTo: rec('moveTo'),
      lineTo: rec('lineTo'),
      arc: rec('arc'),
      fillPath: rec('fillPath'),
      strokePath: rec('strokePath'),
    };
    const pen = new Pen(target, 2, -10, -20);
    pen.fill(0xff0000).circle(0, 0, 5);
    pen.line(3, 0x00ff00).seg([0, 0], [10, 20]);
    pen.poly([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
    expect(calls).toContainEqual(['fillCircle', 20, 40, 10]);
    expect(calls).toContainEqual(['lineStyle', 6, 0x00ff00, 1]);
    expect(calls).toContainEqual(['lineBetween', 20, 40, 40, 80]);
    expect(calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(['beginPath', 'moveTo', 'lineTo', 'closePath', 'fillPath']),
    );
  });
});

describe('clampToSafeX', () => {
  it('keeps a label inside the always-visible 570-wide band', () => {
    expect(clampToSafeX(205, 100)).toBe(SAFE_X_MIN + 100);
    expect(clampToSafeX(595, 100)).toBe(SAFE_X_MAX - 100);
    expect(clampToSafeX(400, 50)).toBe(400);
  });
  it('centres labels wider than the band', () => {
    expect(clampToSafeX(205, 400)).toBe(400);
  });
});
