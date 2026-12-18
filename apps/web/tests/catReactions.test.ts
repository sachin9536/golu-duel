import { describe, expect, it } from 'vitest';
import { CAT_SKINS } from '@golu/shared';
import {
  CAT_DROWSY_AFTER_MS,
  CAT_PALETTES,
  CAT_SLEEP_AFTER_MS,
  catCuesForStep,
  catMood,
  isBlinking,
  paletteFor,
} from '../src/game/catReactions';

describe('cat companion', () => {
  it('has a palette for every skin with the promised accessories', () => {
    for (const s of CAT_SKINS) expect(paletteFor(s)).toBe(CAT_PALETTES[s]);
    expect(CAT_PALETTES.royal.accessory).toBe('crown_cape');
    expect(CAT_PALETTES.fire.accessory).toBe('flame_tail');
    expect(CAT_PALETTES.frost.accessory).toBe('snowflake_collar');
    expect(CAT_PALETTES.classic.accessory).toBe('none');
    expect(CAT_PALETTES.shadow.eye).toBe(0xb86aff);
    expect(new Set(CAT_SKINS.map((s) => CAT_PALETTES[s].fur)).size).toBeGreaterThanOrEqual(4);
  });

  it('hisses when its owner is hit and cheers for the other cat', () => {
    expect(
      catCuesForStep({
        kind: 'hit',
        side: 'left',
        healthDamage: 12,
        absorbed: 0,
        big: false,
        element: 'fire',
        superEffective: false,
      }),
    ).toEqual([
      { side: 'left', reaction: 'hiss' },
      { side: 'right', reaction: 'cheer' },
    ]);
  });

  it('does not react to a fully blocked hit', () => {
    expect(
      catCuesForStep({
        kind: 'hit',
        side: 'left',
        healthDamage: 0,
        absorbed: 9,
        big: false,
        element: 'fire',
        superEffective: false,
      }),
    ).toEqual([]);
  });

  it('cheers on a correct prediction only', () => {
    expect(
      catCuesForStep({ kind: 'prediction', side: 'right', correct: true, decoyed: false }),
    ).toEqual([{ side: 'right', reaction: 'cheer' }]);
    expect(
      catCuesForStep({ kind: 'prediction', side: 'right', correct: false, decoyed: false }),
    ).toEqual([]);
  });

  it('powers up on billi_summon, celebrates on victory and is sad on defeat', () => {
    expect(catCuesForStep({ kind: 'billi', side: 'left' })).toEqual([
      { side: 'left', reaction: 'power_up' },
    ]);
    expect(catCuesForStep({ kind: 'victory', side: 'left' })).toEqual([
      { side: 'left', reaction: 'celebrate' },
      { side: 'right', reaction: 'sad' },
    ]);
    expect(catCuesForStep({ kind: 'ko', side: 'right', draw: false })).toEqual([
      { side: 'right', reaction: 'sad' },
    ]);
    expect(catCuesForStep({ kind: 'ko', side: 'right', draw: true })).toEqual([]);
    expect(catCuesForStep({ kind: 'dodge', side: 'left' })).toEqual([]);
  });

  it('falls asleep after a long idle time', () => {
    expect(catMood(0)).toBe('awake');
    expect(catMood(CAT_DROWSY_AFTER_MS)).toBe('sleepy');
    expect(catMood(CAT_SLEEP_AFTER_MS)).toBe('asleep');
  });

  it('blinks briefly, not constantly', () => {
    let closed = 0;
    for (let t = 0; t < 3400; t += 10) if (isBlinking(t)) closed += 1;
    expect(closed).toBeGreaterThan(0);
    expect(closed).toBeLessThan(34);
  });
});
