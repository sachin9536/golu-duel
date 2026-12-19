import { describe, expect, it } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import {
  MAX_PLAN_MS,
  MAX_REDUCED_PLAN_MS,
  planResolution,
  revealFor,
  stepsForEvents,
} from '../src/game/choreography';
import {
  comboVisual,
  hazardVisual,
  heartbeatScale,
  omenPoint,
  tideLevel,
} from '../src/game/hazardSpec';
import { SFX_IDS, resolveSfxId } from '../src/audio/sfx';

const steps = (events: CombatEvent[], slot: 1 | 2 = 1) =>
  stepsForEvents(events, slot).map((s) => s.step);

describe('choreography for rules 2.1.0 events', () => {
  it('maps a hazard warning and trigger', () => {
    const out = steps([
      { type: 'HAZARD_WARNING', hazardId: 'eruption', onRound: 5 },
      {
        type: 'HAZARD_TRIGGERED',
        hazardId: 'eruption',
        round: 5,
        effects: [
          {
            player: 0,
            damage: 8,
            absorbedByShield: 0,
            healthDamage: 8,
            healthAfter: 50,
            shieldGained: 0,
            status: null,
          },
          {
            player: 1,
            damage: 8,
            absorbedByShield: 3,
            healthDamage: 5,
            healthAfter: 40,
            shieldGained: 0,
            status: null,
          },
        ],
      },
    ]);
    expect(out[0]).toEqual({ kind: 'hazard_warning', hazardId: 'eruption', onRound: 5 });
    expect(out[1]).toMatchObject({ kind: 'hazard_trigger', hazardId: 'eruption' });
    const hits = (out[1] as { hits: Array<{ side: string; healthDamage: number }> }).hits;
    expect(hits.map((h) => h.side)).toEqual(['left', 'right']);
  });

  it('lightning keeps only the struck side; viewer slot flips sides', () => {
    const out = steps(
      [
        {
          type: 'HAZARD_TRIGGERED',
          hazardId: 'lightning_strike',
          round: 5,
          effects: [
            {
              player: 0,
              damage: 10,
              absorbedByShield: 0,
              healthDamage: 10,
              healthAfter: 40,
              shieldGained: 0,
              status: null,
            },
          ],
        },
      ],
      2,
    );
    const hits = (out[0] as { hits: Array<{ side: string }> }).hits;
    expect(hits).toHaveLength(1);
    expect(hits[0]?.side).toBe('right');
  });

  it('maps combos, sudden death and hesitate', () => {
    const out = stepsForEvents(
      [
        { type: 'ACTION_REVEALED', player: 0, actionId: 'hesitate', prediction: null },
        { type: 'COMBO_TRIGGERED', attacker: 1, target: 0, combo: 'shatter', bonus: 4 },
        { type: 'SUDDEN_DEATH', round: 6 },
      ],
      1,
    );
    expect(out[0]?.step).toEqual({ kind: 'hesitate', side: 'left' });
    expect(out[0]?.sfx).toBe('hesitate_fizzle');
    expect(out[1]?.step).toEqual({
      kind: 'combo',
      side: 'right',
      target: 'left',
      combo: 'shatter',
      bonus: 4,
    });
    expect(out[1]?.sfx).toBe('combo_shatter');
    expect(out[2]?.step).toEqual({ kind: 'sudden_death', round: 6 });
  });

  it('does not reveal a card for a hesitating player', () => {
    expect(
      revealFor(
        [{ type: 'ACTION_REVEALED', player: 0, actionId: 'hesitate', prediction: null }],
        1,
      ),
    ).toBeNull();
  });

  it('keeps plan caps', () => {
    const events: CombatEvent[] = [
      { type: 'SUDDEN_DEATH', round: 2 },
      { type: 'HAZARD_WARNING', hazardId: 'high_tide', onRound: 5 },
      { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'steam', bonus: 3 },
      { type: 'COMBO_TRIGGERED', attacker: 1, target: 0, combo: 'overload', bonus: 3 },
    ];
    expect(planResolution({ events }, 1).totalMs).toBeLessThanOrEqual(MAX_PLAN_MS);
    expect(planResolution({ events }, 1, MAX_REDUCED_PLAN_MS).totalMs).toBeLessThanOrEqual(
      MAX_REDUCED_PLAN_MS,
    );
  });
});

describe('hazardSpec', () => {
  it('gives every hazard an omen, trigger and registered sounds', () => {
    for (const id of [
      'eruption',
      'blizzard',
      'restless_spirits',
      'lightning_strike',
      'royal_decree',
      'high_tide',
    ] as const) {
      const v = hazardVisual(id);
      expect(SFX_IDS).toContain(v.triggerSfx);
      expect(SFX_IDS).toContain(v.warnSfx);
      expect(v.warnTitle.length).toBeGreaterThan(5);
    }
  });

  it('omen particles stay inside the world and are deterministic', () => {
    for (const kind of [
      'volcano_smoke',
      'blizzard_clouds',
      'spirits_circle',
      'storm_clouds',
      'trumpets',
      'tide_rising',
    ] as const) {
      for (let i = 0; i < 10; i += 1) {
        const p = omenPoint(kind, i, 10, 3.3);
        expect(p).toEqual(omenPoint(kind, i, 10, 3.3));
        expect(p.alpha).toBeGreaterThanOrEqual(0);
        expect(p.alpha).toBeLessThanOrEqual(1);
        expect(p.y).toBeGreaterThan(-60);
        expect(p.y).toBeLessThan(480);
      }
    }
    expect(tideLevel(6)).toBeLessThan(tideLevel(0));
  });

  it('combo pop text and heartbeat', () => {
    expect(comboVisual('overload', 4).text).toBe('OVERLOAD! +4');
    expect(comboVisual('steam', 2).burst).toBe('steam');
    expect(heartbeatScale(88)).toBeGreaterThan(1.05);
    expect(heartbeatScale(700)).toBeCloseTo(1, 1);
  });

  it('new sounds resolve, including the UI timer tick via aliases', () => {
    expect(resolveSfxId('timer_tick')).toBe('timer_tick');
    expect(resolveSfxId('hesitate')).toBe('hesitate_fizzle');
    expect(resolveSfxId('overload')).toBe('combo_overload');
  });
});
