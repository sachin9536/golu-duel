import { describe, expect, it } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import {
  CHARACTER_ULTIMATES,
  MAX_PLAN_MS,
  MAX_REDUCED_PLAN_MS,
  MAX_ULTIMATE_PLAN_MS,
  passiveIconKind,
  passiveLabel,
  planResolution,
  stepsForEvents,
} from '../src/game/choreography';
import {
  eventAmbientSpec,
  eventBanner,
  eventKey,
  glitchBar,
  risePoint,
  swirlPoint,
} from '../src/game/roundEventSpec';

const steps = (events: CombatEvent[], slot: 1 | 2 = 1) =>
  stepsForEvents(events, slot).map((s) => s.step);

describe('choreography for rules 2.0.0 events', () => {
  it('shows an eye + READ / MISREAD over the predictor', () => {
    const base = {
      type: 'PREDICTION_RESOLVED',
      player: 0,
      predicted: 'attack',
      actual: 'attack',
      correct: true,
      foiledByDecoy: false,
      manaGained: 1,
      chargeGained: 10,
      readyOnRound: 3,
    } as const;
    expect(steps([base])).toEqual([
      { kind: 'prediction', side: 'left', correct: true, decoyed: false },
    ]);
    const wrong = stepsForEvents([{ ...base, player: 1, correct: false, foiledByDecoy: true }], 1);
    expect(wrong[0]?.step).toEqual({
      kind: 'prediction',
      side: 'right',
      correct: false,
      decoyed: true,
    });
    expect(wrong[0]?.sfx).toBe('prediction_wrong');
  });

  it('maps decoy, fake ultimate, reflection and passives to their steps', () => {
    expect(steps([{ type: 'DECOY_TRIGGERED', player: 1, foiledPlayer: 0 }])).toEqual([
      { kind: 'decoy', side: 'right', foiled: 'left' },
    ]);
    expect(
      steps([
        {
          type: 'FAKE_ULTIMATE_REVEALED',
          player: 0,
          punished: true,
          manaDrained: 2,
          manaGained: 1,
        },
      ]),
    ).toEqual([{ kind: 'fake_ultimate', side: 'left', punished: true }]);
    expect(
      steps([
        {
          type: 'PASSIVE_TRIGGERED',
          player: 0,
          passive: 'rising_flames',
          effect: 'stack_gained',
          stacks: 2,
        },
      ]),
    ).toEqual([
      {
        kind: 'passive',
        side: 'left',
        passive: 'rising_flames',
        effect: 'stack_gained',
        stacks: 2,
      },
    ]);
  });

  it('bounces the reflected spell back with the original element', () => {
    const out = steps([
      {
        type: 'SPELL_REFLECTED',
        player: 1,
        attacker: 0,
        reflectedActionId: 'fireball',
        damage: 9,
      },
      {
        type: 'DAMAGE_DEALT',
        attacker: 1,
        target: 0,
        actionId: 'spell_reflection',
        baseDamage: 9,
        modifiers: [],
        totalDamage: 9,
        absorbedByShield: 0,
        healthDamage: 9,
        healthAfter: 70,
      },
    ]);
    expect(out[0]).toMatchObject({
      kind: 'reflect',
      side: 'right',
      attacker: 'left',
      element: 'fire',
    });
    expect(out[1]).toMatchObject({
      kind: 'projectile',
      from: 'right',
      to: 'left',
      element: 'fire',
    });
  });

  it('turns EVENT_EFFECT into sparkles but ignores zero amounts', () => {
    const e = (amount: number): CombatEvent => ({
      type: 'EVENT_EFFECT',
      event: 'mana_storm',
      player: 0,
      kind: 'mana',
      amount,
      valueAfter: 5,
    });
    expect(steps([e(2)])).toEqual([
      { kind: 'event_effect', side: 'left', event: 'mana_storm', resource: 'mana', amount: 2 },
    ]);
    expect(steps([e(0)])).toEqual([]);
  });

  it('replaces the generic cast + projectile with one cinematic per character ultimate', () => {
    for (const id of CHARACTER_ULTIMATES) {
      const out = steps([
        { type: 'ACTION_REVEALED', player: 0, actionId: id, prediction: null },
        {
          type: 'DAMAGE_DEALT',
          attacker: 0,
          target: 1,
          actionId: id,
          baseDamage: 24,
          modifiers: [],
          totalDamage: 24,
          absorbedByShield: 0,
          healthDamage: 24,
          healthAfter: 70,
        },
      ]);
      expect(out.map((s) => s.kind)).toEqual(['ultimate', 'hit']);
      expect(out[0]).toMatchObject({
        kind: 'ultimate',
        side: 'left',
        target: 'right',
        actionId: id,
      });
    }
  });

  it('keeps ultimate plans within 7s, normal plans within 5.5s and reduced motion within 1.5s', () => {
    const ult = (id: (typeof CHARACTER_ULTIMATES)[number], player: 0 | 1): CombatEvent => ({
      type: 'ACTION_REVEALED',
      player,
      actionId: id,
      prediction: null,
    });
    const both = planResolution({ events: [ult('inferno', 0), ult('thunder_god', 1)] }, 1);
    expect(both.totalMs).toBeLessThanOrEqual(MAX_ULTIMATE_PLAN_MS);
    expect(both.totalMs).toBeGreaterThan(MAX_PLAN_MS - 1);
    const one = planResolution({ events: [ult('absolute_zero', 0)] }, 1);
    const cinematic = one.items.find((i) => i.step.kind === 'ultimate');
    expect(cinematic?.durationMs).toBeGreaterThanOrEqual(3000);
    expect(cinematic?.durationMs).toBeLessThanOrEqual(4000);
    expect(one.totalMs).toBeLessThanOrEqual(MAX_ULTIMATE_PLAN_MS);
    const reduced = planResolution(
      { events: [ult('inferno', 0), ult('thunder_god', 1)] },
      1,
      MAX_REDUCED_PLAN_MS,
    );
    expect(reduced.totalMs).toBeLessThanOrEqual(MAX_REDUCED_PLAN_MS);
  });

  it('runs adjacent passive / event pops together', () => {
    const p = (player: 0 | 1): CombatEvent => ({
      type: 'PASSIVE_TRIGGERED',
      player,
      passive: 'soul_harvest',
      effect: 'stack_gained',
      stacks: 1,
    });
    const plan = planResolution({ events: [p(0), p(1)] }, 1);
    expect(plan.items[0]?.startMs).toBe(plan.items[1]?.startMs);
  });

  it('picks passive icons and labels', () => {
    expect(passiveIconKind('rising_flames', 'stack_gained')).toBe('flames');
    expect(passiveIconKind('charged_energy', 'bonus_applied')).toBe('sparks');
    expect(passiveIconKind('soul_harvest', 'stack_gained')).toBe('wisps');
    expect(passiveIconKind('unbreakable', 'emergency_shield')).toBe('barrier');
    expect(passiveIconKind('elusive_presence', 'elusive')).toBe('shimmer');
    expect(passiveIconKind('frozen_focus', 'bonus_applied')).toBe('snow');
    expect(passiveLabel('Rising Flames', 'Heat', 'stack_gained', 2)).toBe('Heat 2');
    expect(passiveLabel('Unbreakable', null, 'emergency_shield', 0)).toBe('UNBREAKABLE!');
  });
});

describe('round event ambient spec', () => {
  it('describes each event and tints a surge by its element', () => {
    expect(eventAmbientSpec(null)).toBeNull();
    expect(eventAmbientSpec({ id: 'mana_storm', element: null })?.kind).toBe('mana_swirl');
    expect(eventAmbientSpec({ id: 'healing_spring', element: null })?.kind).toBe('healing_motes');
    expect(eventAmbientSpec({ id: 'magical_eclipse', element: null })?.overlay).toBeGreaterThan(
      0.3,
    );
    expect(eventAmbientSpec({ id: 'chaos_round', element: null })?.kind).toBe('chaos_glitch');
    const fire = eventAmbientSpec({ id: 'elemental_surge', element: 'fire' });
    const ice = eventAmbientSpec({ id: 'elemental_surge', element: 'ice' });
    expect(fire?.kind).toBe('surge');
    expect(fire?.color).not.toBe(ice?.color);
  });

  it('builds banners with the catalogue title and a stable key', () => {
    expect(eventBanner({ id: 'elemental_surge', element: 'fire' }).title).toBe(
      'ELEMENTAL SURGE: FIRE',
    );
    expect(eventBanner({ id: 'mana_storm', element: null }).sfx).toBe('event_mana_storm');
    expect(eventKey(null)).toBe('');
    expect(eventKey({ id: 'elemental_surge', element: 'ice' })).not.toBe(
      eventKey({ id: 'elemental_surge', element: 'fire' }),
    );
  });

  it('animates swirl, rising motes and glitch bars deterministically', () => {
    expect(swirlPoint(3, 18, 1.2)).toEqual(swirlPoint(3, 18, 1.2));
    expect(risePoint(2, 5).y).toBeLessThan(361);
    const g = glitchBar(1, 2.3);
    expect(glitchBar(1, 2.3)).toEqual(g);
    expect(g.y).toBeGreaterThanOrEqual(0);
    expect(g.y).toBeLessThanOrEqual(450);
  });
});
