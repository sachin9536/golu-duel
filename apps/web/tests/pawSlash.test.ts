import { describe, expect, it } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import {
  BILLI_SLASH_STEP_MS,
  MAX_PLAN_MS,
  planResolution,
  stepDurationMs,
  stepsForEvents,
} from '../src/game/choreography';
import { catCuesForStep } from '../src/game/catReactions';
import {
  ATTACK_SCALE,
  PAW_PHASES,
  barrierPoint,
  contactPoint,
  overshootPoint,
  pawEndPose,
  pawPose,
  pawTiming,
  phaseAt,
  returnPose,
  slashDrawsClaws,
  slashStrokes,
  strokeProgress,
  type PawGeom,
  type SlashOutcome,
} from '../src/game/pawSlashSpec';

const geom = (dir: 1 | -1): PawGeom => ({
  home: dir === 1 ? { x: 115, y: 352 } : { x: 685, y: 352 },
  face: dir === 1 ? { x: 595, y: 238 } : { x: 205, y: 238 },
  dir,
});

const summon = (slash: SlashOutcome | undefined, player: 0 | 1 = 0): CombatEvent => ({
  type: 'BILLI_SUMMONED',
  player,
  outcome: 'heal_8',
  ...(slash ? { baseDamage: 8, slash, slashLanded: slash === 'landed', totalDamage: 8 } : {}),
});

describe('paw-slash spec', () => {
  it('phases add up to one and phaseAt walks through them in order', () => {
    expect(Object.values(PAW_PHASES).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(phaseAt(0).phase).toBe('crouch');
    expect(phaseAt(0.2).phase).toBe('leap');
    expect(phaseAt(0.5).phase).toBe('slash');
    expect(phaseAt(0.9).phase).toBe('react');
    expect(phaseAt(1)).toEqual({ phase: 'react', u: 1 });
    expect(phaseAt(-3).phase).toBe('crouch');
  });

  it('timing splits the step and leaves a return hop', () => {
    const t = pawTiming(1500);
    expect(t.totalMs).toBeGreaterThanOrEqual(1498);
    expect(t.totalMs).toBeLessThanOrEqual(1502);
    expect(t.slashMs).toBeGreaterThan(t.crouchMs);
    expect(t.returnMs).toBe(750);
  });

  for (const dir of [1, -1] as const) {
    describe(`attacker facing ${dir === 1 ? 'right' : 'left'}`, () => {
      const g = geom(dir);
      it('starts at home and crouches', () => {
        const p = pawPose('landed', g, 0);
        expect(p.x).toBe(g.home.x);
        expect(p.y).toBe(g.home.y);
        expect(p.sy).toBeCloseTo(1, 5);
        expect(pawPose('landed', g, PAW_PHASES.crouch).sy).toBeLessThan(0.8);
        // bigger while attacking
        expect(pawPose('landed', g, 0.5).sx).toBeCloseTo(ATTACK_SCALE, 5);
      });

      it('a landed slash leaps to the face and stays clinging while clawing', () => {
        const c = contactPoint(g);
        // contact point is between the cat and the face, never past it
        expect(Math.sign(c.x - g.home.x)).toBe(dir);
        expect(Math.abs(g.face.x - c.x)).toBeLessThan(Math.abs(g.face.x - g.home.x));
        const endLeap = pawPose('landed', g, PAW_PHASES.crouch + PAW_PHASES.leap);
        expect(endLeap.x).toBeCloseTo(c.x, 4);
        expect(endLeap.y).toBeCloseTo(c.y, 4);
        const mid = pawPose('landed', g, 0.2);
        expect(mid.y).toBeLessThan(Math.min(g.home.y, c.y)); // arcs above both ends
        const clawing = pawPose('landed', g, 0.55);
        expect(Math.abs(clawing.x - c.x)).toBeLessThan(3);
      });

      it('a dodged slash sails past the target and skids on the ground', () => {
        const over = overshootPoint(g);
        expect(Math.sign(over.x - g.face.x)).toBe(dir);
        const afterSlash = pawPose(
          'dodged',
          g,
          PAW_PHASES.crouch + PAW_PHASES.leap + PAW_PHASES.slash,
        );
        expect(afterSlash.x).toBeCloseTo(over.x, 3);
        expect(afterSlash.y).toBeCloseTo(over.y, 3);
        const end = pawEndPose('dodged', g);
        expect(Math.sign(end.x - g.face.x)).toBe(dir);
        expect(end.y).toBeCloseTo(g.home.y, 3);
      });

      for (const outcome of ['countered', 'reflected'] as const) {
        it(`a ${outcome} slash stops at the barrier and is repelled back towards home`, () => {
          const b = barrierPoint(g);
          const c = contactPoint(g);
          // the barrier is short of the contact point
          expect(Math.abs(b.x - g.home.x)).toBeLessThan(Math.abs(c.x - g.home.x));
          const atBarrier = pawPose(outcome, g, PAW_PHASES.crouch + PAW_PHASES.leap);
          expect(atBarrier.x).toBeCloseTo(b.x, 3);
          const end = pawEndPose(outcome, g);
          expect(Math.abs(end.x - g.home.x)).toBeLessThan(Math.abs(b.x - g.home.x));
          // squashed against the barrier while trembling
          expect(pawPose(outcome, g, 0.5).sx).toBeLessThan(pawPose('landed', g, 0.5).sx);
        });
      }

      it('the reflected cat tumbles harder than the countered one', () => {
        const near =
          PAW_PHASES.crouch + PAW_PHASES.leap + PAW_PHASES.slash + PAW_PHASES.react * 0.9;
        expect(Math.abs(pawPose('reflected', g, near).angle)).toBeGreaterThan(300);
        expect(Math.abs(pawPose('countered', g, near).angle)).toBeLessThan(40);
      });

      it('the return hop ends exactly at home, upright and unsquashed', () => {
        for (const o of ['landed', 'dodged', 'countered', 'reflected'] as const) {
          const from = pawEndPose(o, g);
          const start = returnPose(from, g.home, 0);
          expect(start.x).toBeCloseTo(from.x, 3);
          const end = returnPose(from, g.home, 1);
          expect(end.x).toBeCloseTo(g.home.x, 6);
          expect(end.y).toBeCloseTo(g.home.y, 6);
          expect(end.angle).toBeCloseTo(0, 6);
          expect(end.sx).toBeCloseTo(1, 6);
          expect(end.sy).toBeCloseTo(1, 6);
        }
      });

      it('three claw strokes rake diagonally across the face, staggered', () => {
        const strokes = slashStrokes(g.face, dir);
        expect(strokes).toHaveLength(3);
        for (const s of strokes) {
          expect(s.to.y).toBeGreaterThan(s.from.y);
          expect(Math.sign(s.to.x - s.from.x)).toBe(dir);
          expect(Math.abs(s.from.x - g.face.x)).toBeLessThan(40);
        }
        expect(strokes.map((s) => s.delay)).toEqual([...strokes.map((s) => s.delay)].sort());
        expect(new Set(strokes.map((s) => s.delay)).size).toBe(3);
      });
    });
  }

  it('stroke progress draws then fades', () => {
    expect(strokeProgress(0.26, 0)).toEqual({ draw: 0, alpha: 0 });
    expect(strokeProgress(0, 0.15).draw).toBeCloseTo(0.5, 5);
    expect(strokeProgress(0, 0.3)).toEqual({ draw: 1, alpha: 1 });
    expect(strokeProgress(0, 1.2).alpha).toBe(0);
  });

  it('only a landed slash draws claws', () => {
    expect(slashDrawsClaws('landed')).toBe(true);
    for (const o of ['dodged', 'countered', 'reflected'] as const)
      expect(slashDrawsClaws(o)).toBe(false);
  });
});

describe('paw-slash choreography', () => {
  it('carries the slash outcome on the billi step and lengthens it', () => {
    const [s] = stepsForEvents([summon('landed')], 1);
    expect(s?.step).toEqual({ kind: 'billi', side: 'left', slash: 'landed' });
    expect(s?.sfx).toBe('billi');
    expect(stepDurationMs(s?.step ?? { kind: 'billi', side: 'left' })).toBe(BILLI_SLASH_STEP_MS);
  });

  it('an event from an older match (no slash fields) keeps the plain summon', () => {
    const [s] = stepsForEvents([summon(undefined)], 1);
    expect(s?.step).toEqual({ kind: 'billi', side: 'left' });
    expect(stepDurationMs(s?.step ?? { kind: 'billi', side: 'left' })).toBe(1100);
    expect(catCuesForStep(s?.step ?? { kind: 'billi', side: 'left' })).toEqual([
      { side: 'left', reaction: 'power_up' },
    ]);
  });

  it('the slashing cat powers up itself when home, not at the start of the step', () => {
    expect(catCuesForStep({ kind: 'billi', side: 'left', slash: 'landed' })).toEqual([]);
  });

  it('a landed slash is the paw itself: no projectile, then the hit on the victim', () => {
    const out = stepsForEvents(
      [
        summon('landed', 1),
        {
          type: 'DAMAGE_DEALT',
          attacker: 1,
          target: 0,
          actionId: 'billi_summon',
          baseDamage: 8,
          modifiers: [],
          finalDamage: 8,
          absorbedByShield: 0,
          healthDamage: 8,
          healthAfter: 80,
        } as unknown as CombatEvent,
      ],
      1,
    ).map((x) => x.step);
    expect(out.map((s) => s.kind)).toEqual(['billi', 'hit']);
    expect(out[0]).toEqual({ kind: 'billi', side: 'right', slash: 'landed' });
    const hit = out[1];
    expect(hit?.kind === 'hit' && hit.side).toBe('left');
    expect(hit?.kind === 'hit' && hit.heavy).toBe(true);
  });

  it('a dodged slash plays the dodge inside the paw step (no separate projectile/dodge)', () => {
    const out = stepsForEvents(
      [
        summon('dodged'),
        { type: 'ATTACK_DODGED', attacker: 0, defender: 1, actionId: 'billi_summon' },
      ],
      1,
    ).map((x) => x.step.kind);
    expect(out).toEqual(['billi']);
  });

  it('a countered slash keeps the counter step but drops the fake projectile', () => {
    const out = stepsForEvents(
      [
        summon('countered'),
        {
          type: 'COUNTERSPELL_SUCCESS',
          player: 1,
          cancelledPlayer: 0,
          cancelledActionId: 'billi_summon',
        },
      ],
      1,
    ).map((x) => x.step.kind);
    expect(out).toEqual(['billi', 'counter']);
  });

  it('other attacks still fly and dodge normally', () => {
    const out = stepsForEvents(
      [{ type: 'ATTACK_DODGED', attacker: 0, defender: 1, actionId: 'fireball' }],
      1,
    ).map((x) => x.step.kind);
    expect(out).toEqual(['projectile', 'dodge']);
  });

  it('a reflected slash still shows the reflection and the reflected damage as a heavy hit', () => {
    const out = stepsForEvents(
      [
        summon('reflected'),
        {
          type: 'SPELL_REFLECTED',
          player: 1,
          attacker: 0,
          reflectedActionId: 'billi_summon',
          reflectedDamage: 4,
        } as unknown as CombatEvent,
        {
          type: 'DAMAGE_DEALT',
          attacker: 1,
          target: 0,
          actionId: 'spell_reflection',
          baseDamage: 4,
          modifiers: [],
          finalDamage: 4,
          absorbedByShield: 0,
          healthDamage: 4,
          healthAfter: 90,
        } as unknown as CombatEvent,
      ],
      1,
    ).map((x) => x.step);
    expect(out.map((s) => s.kind)).toEqual(['billi', 'reflect', 'projectile', 'hit']);
    const hit = out[3];
    expect(hit?.kind === 'hit' && hit.heavy).toBe(true);
  });

  it('an OVERDRIVE event becomes an overdrive step that runs alongside its twin', () => {
    const ev = (player: 0 | 1): CombatEvent => ({
      type: 'OVERDRIVE',
      player,
      manaGained: 1,
      manaAfter: 5,
      round: 4,
    });
    const plan = planResolution({ events: [ev(0), ev(1)] }, 1);
    expect(plan.items.map((i) => i.step)).toEqual([
      { kind: 'overdrive', side: 'left' },
      { kind: 'overdrive', side: 'right' },
    ]);
    expect(plan.items[1]?.startMs).toBe(0);
  });

  it('a plan with a paw-slash still fits the time cap', () => {
    const events: CombatEvent[] = [
      summon('landed'),
      summon('dodged', 1),
      { type: 'ATTACK_DODGED', attacker: 1, defender: 0, actionId: 'billi_summon' },
    ];
    const plan = planResolution({ events }, 1);
    expect(plan.totalMs).toBeLessThanOrEqual(MAX_PLAN_MS);
  });
});
