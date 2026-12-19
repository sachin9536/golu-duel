import { describe, expect, it } from 'vitest';
import {
  BASE_POSITIONS,
  IMPORTANT_BOX,
  NO_INSETS,
  fitScale,
  layoutFor,
  stageFrame,
} from '../src/game/stageFrame';
import { getSafeBand, resetSafeBand, setSafeBand, clampToSafeX } from '../src/game/fxMath';

const VIEWPORTS: Array<[number, number]> = [
  [844, 390],
  [915, 412],
  [667, 375],
  [390, 844],
  [412, 915],
  [375, 667],
  [1280, 720],
];

describe('stageFrame', () => {
  it('detects layout from aspect', () => {
    expect(layoutFor(844, 390)).toBe('wide');
    expect(layoutFor(390, 844)).toBe('tall');
  });

  it('never crops the important box, in either mode', () => {
    for (const [w, h] of VIEWPORTS) {
      for (const mode of ['choose', 'watch'] as const) {
        const f = stageFrame(w, h, mode, NO_INSETS);
        const box = IMPORTANT_BOX[f.layout];
        expect(f.left + box.x0 * f.scale).toBeGreaterThanOrEqual(-1);
        expect(f.left + box.x1 * f.scale).toBeLessThanOrEqual(w + 1);
        expect(f.top + box.y0 * f.scale).toBeGreaterThanOrEqual(-1);
        expect(f.top + box.y1 * f.scale).toBeLessThanOrEqual(h + 1);
      }
    }
  });

  it('watch is larger than choose', () => {
    for (const [w, h] of VIEWPORTS) {
      expect(stageFrame(w, h, 'watch', NO_INSETS).scale).toBeGreaterThan(
        stageFrame(w, h, 'choose', NO_INSETS).scale,
      );
    }
  });

  it('portrait draws wizards much larger than the old 570-wide crop', () => {
    const f = stageFrame(390, 844, 'choose', NO_INSETS);
    expect(f.scale).toBeGreaterThan(390 / 570 + 0.05);
    expect(stageFrame(390, 844, 'watch', NO_INSETS).scale).toBeGreaterThan(390 / 570 + 0.15);
  });

  it('respects insets and reports the visible world band', () => {
    const f = stageFrame(844, 390, 'choose', { top: 46, right: 300, bottom: 0, left: 0 });
    expect(f.scale).toBeLessThan(stageFrame(844, 390, 'choose', NO_INSETS).scale);
    expect(f.visibleX.max).toBeGreaterThan(f.visibleX.min);
  });

  it('wizards stand closer together in portrait', () => {
    const w = BASE_POSITIONS.wide;
    const t = BASE_POSITIONS.tall;
    expect(t.right - t.left).toBeLessThan(w.right - w.left);
  });

  it('fitScale shrinks wide labels to the band', () => {
    expect(fitScale(200, { min: 100, max: 700 })).toBe(1);
    expect(fitScale(900, { min: 200, max: 600 })).toBeLessThan(0.5);
  });

  it('safe band is adjustable and resettable', () => {
    setSafeBand(200, 600);
    expect(getSafeBand()).toEqual({ min: 200, max: 600 });
    expect(clampToSafeX(100, 50)).toBe(250);
    resetSafeBand();
    expect(getSafeBand().min).toBeLessThan(200);
  });
});
