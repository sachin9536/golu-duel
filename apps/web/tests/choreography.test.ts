import { describe, expect, it } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import {
  MAX_BANKA_PLAN_MS,
  MAX_PLAN_MS,
  MAX_REDUCED_PLAN_MS,
  impactSfx,
  revealFor,
  elementOf,
  planResolution,
  sideOf,
  stepsForEvents,
} from '../src/game/choreography';
import { modelFromView } from '../src/game/model';
import { makeView, player, combatant } from './fixtures';

const dmg = (over: Partial<Extract<CombatEvent, { type: 'DAMAGE_DEALT' }>> = {}): CombatEvent => ({
  type: 'DAMAGE_DEALT',
  attacker: 0,
  target: 1,
  actionId: 'fireball',
  baseDamage: 18,
  modifiers: [],
  totalDamage: 18,
  absorbedByShield: 0,
  healthDamage: 18,
  healthAfter: 82,
  ...over,
});

describe('choreography (events -> visuals only)', () => {
  it('puts the viewer on the left regardless of slot', () => {
    expect(sideOf(0, 1)).toBe('left');
    expect(sideOf(1, 1)).toBe('right');
    expect(sideOf(0, 2)).toBe('right');
    expect(sideOf(1, 2)).toBe('left');
  });

  it('maps actions to projectile elements', () => {
    expect(elementOf('fireball')).toBe('fire');
    expect(elementOf('water_surge')).toBe('water');
    expect(elementOf('ice_shard')).toBe('ice');
    expect(elementOf('lightning_bolt')).toBe('lightning');
    expect(elementOf('shadow_drain')).toBe('shadow');
    expect(elementOf('khushi_steal')).toBe('coins');
    expect(elementOf('banka_yadav')).toBe('arcane');
  });

  it('turns a damaging hit into projectile + hit using the server numbers', () => {
    const steps = stepsForEvents([dmg({ healthDamage: 7, absorbedByShield: 11 })], 1).map(
      (s) => s.step,
    );
    expect(steps[0]).toMatchObject({
      kind: 'projectile',
      from: 'left',
      to: 'right',
      element: 'fire',
      outcome: 'hit',
    });
    expect(steps[1]).toMatchObject({
      kind: 'hit',
      side: 'right',
      healthDamage: 7,
      absorbed: 11,
      big: false,
      element: 'fire',
      superEffective: false,
    });
  });

  it('makes Banka Yadav the dramatic sequence (charge + big projectile + big hit)', () => {
    const steps = stepsForEvents(
      [
        { type: 'ACTION_REVEALED', player: 0, actionId: 'banka_yadav', prediction: null },
        dmg({ actionId: 'banka_yadav', healthDamage: 36 }),
      ],
      1,
    ).map((s) => s.step);
    expect(steps.map((s) => s.kind)).toEqual(['banka_charge', 'projectile', 'hit']);
    expect(steps[1]).toMatchObject({ big: true });
    expect(steps[2]).toMatchObject({ big: true, healthDamage: 36 });
  });

  it('maps dodge, counter, shield, billi, coins and ending events', () => {
    const kinds = stepsForEvents(
      [
        { type: 'ATTACK_DODGED', attacker: 0, defender: 1, actionId: 'ice_shard' },
        {
          type: 'COUNTERSPELL_SUCCESS',
          player: 1,
          cancelledPlayer: 0,
          cancelledActionId: 'fireball',
        },
        {
          type: 'SHIELD_GAINED',
          player: 0,
          source: 'lallu_defence',
          amount: 25,
          requested: 25,
          expiresAfterRound: 2,
          shieldTotal: 25,
        },
        { type: 'BILLI_SUMMONED', player: 0, outcome: 'shield_10' },
        { type: 'MANA_STOLEN', thief: 0, victim: 1, amount: 2, gained: 2 },
        { type: 'MATCH_ENDED', outcome: { kind: 'win', winner: 0 } },
      ],
      1,
    ).map((s) => s.step);
    expect(kinds.map((k) => k.kind)).toEqual([
      'projectile',
      'dodge',
      'projectile',
      'counter',
      'shield',
      'billi',
      'coins',
      'ko',
      'victory',
    ]);
    expect(kinds[0]).toMatchObject({ outcome: 'dodged' });
    expect(kinds[2]).toMatchObject({ outcome: 'countered' });
    expect(kinds[4]).toMatchObject({ golden: true });
  });

  it('never invents numbers: a plan with no events is empty', () => {
    expect(planResolution({ events: [] }, 1)).toEqual({ items: [], totalMs: 0 });
  });

  it('caps long resolutions at the animation budget and keeps steps ordered', () => {
    const events = Array.from({ length: 12 }, () => dmg());
    const plan = planResolution({ events }, 2);
    expect(plan.totalMs).toBeLessThanOrEqual(MAX_PLAN_MS);
    const starts = plan.items.map((i) => i.startMs);
    expect([...starts].sort((a, b) => a - b)).toEqual(starts);
  });

  it('runs adjacent casts in parallel', () => {
    const plan = planResolution(
      {
        events: [
          { type: 'ACTION_REVEALED', player: 0, actionId: 'fireball', prediction: null },
          { type: 'ACTION_REVEALED', player: 1, actionId: 'dodge', prediction: null },
        ],
      },
      1,
    );
    const casts = plan.items.filter((i) => i.step.kind === 'cast');
    expect(casts).toHaveLength(2);
    expect(casts[0]?.startMs).toBe(casts[1]?.startMs);
  });

  it('starts every resolution with a simultaneous two-card reveal', () => {
    const events: CombatEvent[] = [
      { type: 'ACTION_REVEALED', player: 0, actionId: 'fireball', prediction: null },
      { type: 'ACTION_REVEALED', player: 1, actionId: 'counterspell', prediction: null },
      dmg(),
    ];
    const plan = planResolution({ events }, 2);
    expect(plan.items[0]).toMatchObject({
      step: { kind: 'reveal', left: 'counterspell', right: 'fireball' },
      startMs: 0,
      sfx: 'card_flip',
    });
    expect(revealFor([], 1)).toBeNull();
    expect(planResolution({ events: [dmg()] }, 1).items[0]?.step.kind).toBe('projectile');
  });

  it('flags super-effective hits from the server modifiers only', () => {
    const plain = stepsForEvents([dmg()], 1).map((s) => s.step);
    expect(plain[1]).toMatchObject({ superEffective: false });
    const frozen = stepsForEvents(
      [dmg({ modifiers: [{ kind: 'percent', source: 'frozen_bonus', value: 25 }] })],
      1,
    ).map((s) => s.step);
    expect(frozen[1]).toMatchObject({ superEffective: true });
    const soaked = stepsForEvents(
      [
        dmg({
          actionId: 'lightning_bolt',
          modifiers: [{ kind: 'flat', source: 'soaked_bonus', value: 5 }],
        }),
      ],
      1,
    ).map((s) => s.step);
    expect(soaked[1]).toMatchObject({ superEffective: true, element: 'lightning' });
  });

  it('uses per-element impact sounds, drain beams for Shadow Drain and win/lose jingles', () => {
    expect(impactSfx('fire')).toBe('impact_fire');
    expect(impactSfx('coins')).toBe('hit');
    const fire = stepsForEvents([dmg()], 1);
    expect(fire[1]?.sfx).toBe('impact_fire');
    const heal = stepsForEvents(
      [
        {
          type: 'HEALED',
          player: 0,
          source: 'shadow_drain',
          requested: 5,
          amount: 5,
          reducedByCurse: false,
          healthAfter: 90,
        },
      ],
      1,
    ).map((s) => s.step);
    expect(heal[0]).toMatchObject({ kind: 'heal', side: 'left', drainFrom: 'right' });
    const win = stepsForEvents([{ type: 'MATCH_ENDED', outcome: { kind: 'win', winner: 0 } }], 1);
    expect(win.map((s) => s.sfx)).toEqual(['banner', 'victory']);
    const lose = stepsForEvents([{ type: 'MATCH_ENDED', outcome: { kind: 'win', winner: 1 } }], 1);
    expect(lose.map((s) => s.sfx)).toEqual(['banner', 'defeat']);
    const draw = stepsForEvents([{ type: 'MATCH_ENDED', outcome: { kind: 'draw' } }], 1).map(
      (s) => s.step,
    );
    expect(draw).toEqual([
      { kind: 'ko', side: 'left', draw: true },
      { kind: 'ko', side: 'right', draw: true },
    ]);
  });

  it('gives Banka Yadav a longer budget and reduced motion a hard 1.5 s cap', () => {
    const banka: CombatEvent[] = [
      { type: 'ACTION_REVEALED', player: 0, actionId: 'banka_yadav', prediction: null },
      dmg({ actionId: 'banka_yadav', healthDamage: 36 }),
      ...Array.from({ length: 10 }, () => dmg()),
    ];
    const plan = planResolution({ events: banka }, 1);
    expect(plan.totalMs).toBeLessThanOrEqual(MAX_BANKA_PLAN_MS);
    expect(plan.totalMs).toBeGreaterThan(MAX_PLAN_MS - 1);
    const reduced = planResolution({ events: banka }, 1, MAX_REDUCED_PLAN_MS);
    expect(reduced.totalMs).toBeLessThanOrEqual(MAX_REDUCED_PLAN_MS);
  });
});

describe('modelFromView', () => {
  it('maps shields, golden bubble, Billi and defeat from the authoritative view', () => {
    const view = makeView({
      phase: 'finished',
      status: 'completed',
      outcome: { kind: 'win', winnerSlot: 1, reason: 'knockout' },
      players: [
        player(1, {
          combat: combatant('pyromancer', {
            shield: 25,
            shields: [{ amount: 25, expiresAfterRound: 3, source: 'lallu_defence' }],
            billiCompanion: true,
          }),
        }),
        player(2),
      ],
    });
    const m = modelFromView(view);
    expect(m?.left).toMatchObject({
      characterId: 'pyromancer',
      hasShield: true,
      golden: true,
      billi: true,
      defeated: false,
    });
    expect(m?.right).toMatchObject({ characterId: 'frost_witch', defeated: true });
  });

  it('returns null until both characters are known', () => {
    expect(
      modelFromView(makeView({ players: [player(1), player(2, { characterId: null })] })),
    ).toBeNull();
  });
});
