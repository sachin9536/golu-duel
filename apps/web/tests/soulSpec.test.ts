import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS } from '@golu/combat-engine';
import {
  HEAVY_DAMAGE,
  IDLE_QUIRKS,
  IMPATIENT_AFTER_MS,
  IMPATIENT_CYCLE_MS,
  QUIRK_MIN_MS,
  QUIRK_SPAN_MS,
  LOW_HEALTH_AT,
  canFidget,
  dizzyStar,
  hashUnit,
  impatientCue,
  isHeavyHit,
  isWaiting,
  moodOf,
  nextQuirkDelayMs,
  overdriveAura,
  smugLine,
  soulCuesForStep,
} from '../src/game/soulSpec';

describe('idle quirks', () => {
  it('every character has its own quirk', () => {
    const ids = CHARACTER_IDS.map((c) => IDLE_QUIRKS[c].id);
    expect(new Set(ids).size).toBe(CHARACTER_IDS.length);
    expect(IDLE_QUIRKS.pyromancer.id).toBe('wand_twirl');
    expect(IDLE_QUIRKS.frost_witch.id).toBe('snowflake_puff');
    expect(IDLE_QUIRKS.stormcaller.id).toBe('crackle_zap');
    expect(IDLE_QUIRKS.necromancer.id).toBe('skull_puff');
    expect(IDLE_QUIRKS.earth_guardian.id).toBe('pebble_stomp');
    expect(IDLE_QUIRKS.shadow_mage.id).toBe('smoke_blink');
  });

  it('the delay is every few seconds, deterministic and varied', () => {
    const delays = Array.from({ length: 40 }, (_, i) => nextQuirkDelayMs(i));
    for (const d of delays) {
      expect(d).toBeGreaterThanOrEqual(QUIRK_MIN_MS);
      expect(d).toBeLessThanOrEqual(QUIRK_MIN_MS + QUIRK_SPAN_MS);
    }
    expect(new Set(delays).size).toBeGreaterThan(20);
    expect(nextQuirkDelayMs(7)).toBe(nextQuirkDelayMs(7));
    for (let i = 0; i < 50; i += 1) {
      expect(hashUnit(i)).toBeGreaterThanOrEqual(0);
      expect(hashUnit(i)).toBeLessThan(1);
    }
  });

  it('fidgets only while planning, not resolving, not knocked out', () => {
    expect(canFidget('planning', false, false)).toBe(true);
    expect(canFidget('planning', true, false)).toBe(false);
    expect(canFidget('planning', false, true)).toBe(false);
    expect(canFidget('resolving', false, false)).toBe(false);
    expect(canFidget('finished', false, false)).toBe(false);
  });
});

describe('impatience', () => {
  it('starts after 15 s and alternates foot tap / yawn', () => {
    expect(impatientCue(0)).toBeNull();
    expect(impatientCue(IMPATIENT_AFTER_MS - 1)).toBeNull();
    expect(impatientCue(IMPATIENT_AFTER_MS)).toEqual({ cue: 'foot_tap', cycle: 0 });
    expect(impatientCue(IMPATIENT_AFTER_MS + IMPATIENT_CYCLE_MS)).toEqual({
      cue: 'yawn',
      cycle: 1,
    });
    expect(impatientCue(IMPATIENT_AFTER_MS + 2 * IMPATIENT_CYCLE_MS + 1)?.cue).toBe('foot_tap');
  });

  it('only a planning, unlocked, non-resolving wizard waits', () => {
    expect(isWaiting('planning', false, false)).toBe(true);
    expect(isWaiting('planning', false, true)).toBe(false);
    expect(isWaiting('planning', true, false)).toBe(false);
    expect(isWaiting('resolving', false, false)).toBe(false);
  });
});

describe('mood overlays', () => {
  const base = { frozen: false, overdrive: false, health: 100, defeated: false };
  it('sweats and shivers when frozen', () => {
    expect(moodOf({ ...base, frozen: true })).toEqual({ sweat: true, shiver: true });
  });
  it('sweats (no shiver) on overdrive or low health', () => {
    expect(moodOf({ ...base, overdrive: true })).toEqual({ sweat: true, shiver: false });
    expect(moodOf({ ...base, health: LOW_HEALTH_AT })).toEqual({ sweat: true, shiver: false });
    expect(moodOf({ ...base, health: LOW_HEALTH_AT + 1 })).toEqual({ sweat: false, shiver: false });
  });
  it('shows nothing for a defeated wizard', () => {
    expect(moodOf({ ...base, frozen: true, overdrive: true, defeated: true })).toEqual({
      sweat: false,
      shiver: false,
    });
  });
});

describe('overdrive aura', () => {
  it('is a static glow in Calm', () => {
    expect(overdriveAura(0, false)).toEqual(overdriveAura(98765, false));
  });
  it('pulses and flickers in motion modes, within sane bounds', () => {
    const looks = Array.from({ length: 400 }, (_, i) => overdriveAura(i * 37, true));
    const alphas = looks.map((l) => l.alpha);
    expect(Math.max(...alphas)).toBeGreaterThan(Math.min(...alphas) + 0.1);
    for (const l of looks) {
      expect(l.alpha).toBeGreaterThan(0.4);
      expect(l.alpha).toBeLessThan(0.9);
    }
    expect(new Set(looks.map((l) => l.tint)).size).toBeGreaterThan(3);
  });
});

describe('comic reactions', () => {
  it('heavy hits: 20+ damage, Banka Yadav, the paw-slash and reflected damage', () => {
    expect(isHeavyHit('fireball', HEAVY_DAMAGE - 1)).toBe(false);
    expect(isHeavyHit('fireball', HEAVY_DAMAGE)).toBe(true);
    expect(isHeavyHit('banka_yadav', 12)).toBe(true);
    expect(isHeavyHit('billi_summon', 8)).toBe(true);
    expect(isHeavyHit('spell_reflection', 4)).toBe(true);
    expect(isHeavyHit('banka_yadav', 0)).toBe(false);
    expect(isHeavyHit('billi_summon', 0)).toBe(false);
  });

  it('maps steps to smug / heavy / overdrive cues', () => {
    expect(soulCuesForStep({ kind: 'counter', side: 'left', cancelledSide: 'right' })).toEqual([
      { side: 'left', cue: 'smug' },
    ]);
    expect(soulCuesForStep({ kind: 'dodge', side: 'right' })).toEqual([
      { side: 'right', cue: 'smug' },
    ]);
    expect(soulCuesForStep({ kind: 'coins', from: 'left', to: 'right', amount: 1 })).toEqual([
      { side: 'right', cue: 'smug' },
    ]);
    expect(
      soulCuesForStep({ kind: 'prediction', side: 'left', correct: true, decoyed: false }),
    ).toEqual([{ side: 'left', cue: 'smug' }]);
    expect(
      soulCuesForStep({ kind: 'prediction', side: 'left', correct: false, decoyed: false }),
    ).toEqual([]);
    expect(soulCuesForStep({ kind: 'billi', side: 'left', slash: 'dodged' })).toEqual([
      { side: 'right', cue: 'smug' },
    ]);
    expect(soulCuesForStep({ kind: 'billi', side: 'left', slash: 'landed' })).toEqual([]);
    expect(soulCuesForStep({ kind: 'overdrive', side: 'right' })).toEqual([
      { side: 'right', cue: 'overdrive' },
    ]);
    const hit = {
      kind: 'hit',
      side: 'right',
      healthDamage: 25,
      absorbed: 0,
      big: false,
      element: 'fire',
      superEffective: false,
    } as const;
    expect(soulCuesForStep(hit)).toEqual([]);
    expect(soulCuesForStep({ ...hit, heavy: true })).toEqual([{ side: 'right', cue: 'heavy' }]);
  });

  it('smug lines cycle', () => {
    expect(smugLine(0)).toBe('HA!');
    expect(smugLine(3)).toBe('HA!');
    expect(smugLine(-1)).not.toBe('');
  });

  it('dizzy stars orbit, with depth that flips front/back', () => {
    const zs = Array.from({ length: 24 }, (_, i) => dizzyStar(0, 3, i * 60).z);
    expect(Math.max(...zs)).toBeGreaterThan(0.9);
    expect(Math.min(...zs)).toBeLessThan(-0.9);
    const p = dizzyStar(1, 3, 400);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(42);
    expect(Math.abs(p.y)).toBeLessThanOrEqual(9);
  });
});
