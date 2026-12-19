import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import { Battle } from '../src/ui/battle/Battle';
import { guessEligibility } from '../src/ui/battle/guess';
import { hapticForEvents } from '../src/ui/battle/hapticCues';
import { secondsLeft } from '../src/ui/battle/useCountdown';
import { battlePhaseOf } from '../src/state/battlePhase';
import { appReducer, battlePhase, createInitialState, type AppState } from '../src/state/reducer';
import { BIG_HIT_DAMAGE, haptic, vibrationEnabled } from '../src/lib/haptics';
import { authedState, combatant, makeResolution, makeView, player, renderApp } from './fixtures';

vi.mock('../src/game/phaserArena', () => ({
  createArenaController: () => Promise.reject(new Error('no webgl in tests')),
}));

const base = (): AppState =>
  appReducer(createInitialState(), { type: 'match/state', view: makeView() });

describe('battle phase transitions (reducer)', () => {
  it('goes choose -> locked -> watch -> choose', () => {
    let s = base();
    expect(battlePhase(s)).toBe('choose');

    // Locking in (the server view now carries your locked action).
    s = appReducer(s, {
      type: 'match/state',
      view: makeView({ stateVersion: 2, yourLockedAction: 'fireball' }),
    });
    expect(battlePhase(s)).toBe('locked');

    // The round resolves: the arena plays it, drawer and extras slide away.
    const next = makeView({ stateVersion: 3, round: 2 });
    s = appReducer(s, {
      type: 'round/resolved',
      matchId: next.matchId,
      resolution: makeResolution({ round: 1 }),
      view: next,
    });
    expect(s.animating).toBe(true);
    expect(battlePhase(s)).toBe('watch');

    // Choreography ends: back to choosing the next round.
    s = appReducer(s, { type: 'animation/done' });
    expect(battlePhase(s)).toBe('choose');
  });

  it('a timer expiry resolves a round the client did not lock for: straight to watch', () => {
    let s = base();
    const next = makeView({ stateVersion: 2, round: 2 });
    s = appReducer(s, {
      type: 'round/resolved',
      matchId: next.matchId,
      resolution: makeResolution({ round: 1 }),
      view: next,
    });
    expect(battlePhase(s)).toBe('watch');
  });

  it('is pure: locked only while planning, finished matches are never locked', () => {
    const planning = makeView({ yourLockedAction: 'fireball' });
    expect(battlePhaseOf(planning, false)).toBe('locked');
    expect(battlePhaseOf(planning, true)).toBe('watch');
    expect(battlePhaseOf({ ...planning, phase: 'finished' }, false)).toBe('choose');
    expect(battlePhase(createInitialState())).toBe('choose');
  });
});

describe('banner queue (reducer)', () => {
  const events: CombatEvent[] = [
    { type: 'COMBO_TRIGGERED', attacker: 0, target: 1, combo: 'overload', bonus: 6 },
    {
      type: 'HAZARD_TRIGGERED',
      hazardId: 'eruption',
      round: 5,
      effects: [],
    },
    { type: 'SUDDEN_DEATH', round: 5 },
  ];

  it('queues combo, hazard and sudden death banners once each, in order', () => {
    const view = makeView({ stateVersion: 2, round: 6 });
    const action = {
      type: 'round/resolved' as const,
      matchId: view.matchId,
      resolution: makeResolution({ round: 5, events }),
      view,
    };
    let s = appReducer(base(), action);
    expect(s.banners.map((b) => b.kind)).toEqual(['combo', 'hazard', 'sudden']);
    // The same resolution again (resync) does not duplicate banners.
    s = appReducer(s, { ...action, view: { ...view, stateVersion: 3 } });
    expect(s.banners).toHaveLength(3);
    const head = s.banners[0];
    s = appReducer(s, { type: 'banner/shift', id: head?.id ?? -1 });
    expect(s.banners.map((b) => b.kind)).toEqual(['hazard', 'sudden']);
  });

  it('clears the queue when the match changes', () => {
    const view = makeView({ stateVersion: 2, round: 6 });
    let s = appReducer(base(), {
      type: 'round/resolved',
      matchId: view.matchId,
      resolution: makeResolution({ round: 5, events }),
      view,
    });
    expect(s.banners.length).toBeGreaterThan(0);
    s = appReducer(s, {
      type: 'match/state',
      view: makeView({ matchId: '22222222-2222-4222-8222-222222222222' }),
    });
    expect(s.banners).toEqual([]);
  });
});

describe('guess eligibility', () => {
  it('offers the guess when ready and mana covers card + 1', () => {
    expect(guessEligibility(makeView(), 2)).toEqual({ offer: true, cost: 3 });
  });

  it('does not offer on lockout (guess on cooldown)', () => {
    const view = makeView({
      round: 2,
      players: [
        player(1, { combat: combatant('pyromancer', { predictionReadyOnRound: 4 }) }),
        player(2),
      ],
    });
    const e = guessEligibility(view, 2);
    expect(e.offer).toBe(false);
    if (!e.offer) {
      expect(e.reason).toBe('cooldown');
      expect(e.toast).toBe('Guess on cooldown, back in round 4');
    }
  });

  it('does not offer when mana cannot cover cost + 1, but does at exactly cost + 1', () => {
    const poor = makeView({
      players: [player(1, { combat: combatant('pyromancer', { mana: 2 }) }), player(2)],
    });
    const e = guessEligibility(poor, 2);
    expect(e.offer).toBe(false);
    if (!e.offer) expect(e.toast).toBe('Not enough mana to guess');
    const exact = makeView({
      players: [player(1, { combat: combatant('pyromancer', { mana: 3 }) }), player(2)],
    });
    expect(guessEligibility(exact, 2).offer).toBe(true);
  });

  it('lockout wins over mana as the stated reason', () => {
    const view = makeView({
      round: 1,
      players: [
        player(1, { combat: combatant('pyromancer', { mana: 0, predictionReadyOnRound: 3 }) }),
        player(2),
      ],
    });
    const e = guessEligibility(view, 2);
    expect(!e.offer && e.reason).toBe('cooldown');
  });
});

describe('haptics', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'vibrate');
  afterEach(() => {
    if (original) Object.defineProperty(globalThis.navigator, 'vibrate', original);
    else Reflect.deleteProperty(globalThis.navigator, 'vibrate');
  });
  const stub = () => {
    const fn = vi.fn(() => true);
    Object.defineProperty(globalThis.navigator, 'vibrate', { value: fn, configurable: true });
    return fn;
  };

  it('vibrates by default (flag missing), not when the flag is off or motion is reduced', () => {
    const fn = stub();
    expect(haptic('ko', { settings: {}, reducedMotion: false })).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(haptic('ko', { settings: { vibration: false }, reducedMotion: false })).toBe(false);
    expect(haptic('ko', { settings: { vibration: true }, reducedMotion: true })).toBe(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('is a safe no-op without navigator.vibrate and reads settings defensively', () => {
    Reflect.deleteProperty(globalThis.navigator, 'vibrate');
    expect(haptic('hit', { settings: {}, reducedMotion: false })).toBe(false);
    expect(vibrationEnabled(null)).toBe(true);
    expect(vibrationEnabled(undefined)).toBe(true);
    expect(vibrationEnabled({ vibration: 'no' })).toBe(true);
    expect(vibrationEnabled({ vibration: false })).toBe(false);
  });

  it('picks the strongest cue for a resolution', () => {
    const hit = (healthDamage: number, target: 0 | 1, healthAfter = 50): CombatEvent => ({
      type: 'DAMAGE_DEALT',
      attacker: 0,
      target,
      actionId: 'fireball',
      baseDamage: healthDamage,
      modifiers: [],
      totalDamage: healthDamage,
      absorbedByShield: 0,
      healthDamage,
      healthAfter,
    });
    expect(hapticForEvents([hit(5, 1)], 1)).toBeNull();
    expect(hapticForEvents([hit(BIG_HIT_DAMAGE, 1)], 1)).toBe('bigHit');
    // A big hit on the opponent is not a big hit on you.
    expect(hapticForEvents([hit(BIG_HIT_DAMAGE, 0)], 1)).toBeNull();
    expect(hapticForEvents([hit(BIG_HIT_DAMAGE, 1, 0)], 1)).toBe('ko');
    expect(
      hapticForEvents(
        [{ type: 'ACTION_REVEALED', player: 0, actionId: 'banka_yadav', prediction: null }],
        1,
      ),
    ).toBe('ultimate');
    expect(
      hapticForEvents([hit(BIG_HIT_DAMAGE, 1, 0), { type: 'SUDDEN_DEATH', round: 4 }], 1),
    ).toBe('suddenDeath');
  });
});

describe('turn timer', () => {
  it('rounds seconds up and clamps at zero', () => {
    const now = Date.parse('2026-01-01T00:00:00.000Z');
    expect(secondsLeft('2026-01-01T00:00:10.100Z', now)).toBe(11);
    expect(secondsLeft('2025-12-31T23:59:00.000Z', now)).toBe(0);
    expect(secondsLeft(null, now)).toBeNull();
    expect(secondsLeft('nonsense', now)).toBeNull();
  });

  it('shows a ring in the HUD that turns red under 10 seconds', () => {
    const view = makeView({
      options: { mode: 'standard', turnSeconds: 30 },
      roundDeadline: new Date(Date.now() + 5000).toISOString(),
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    const ring = screen.getByTestId('turn-timer');
    expect(ring.getAttribute('data-urgent')).toBe('true');
    expect(Number(ring.textContent)).toBeLessThanOrEqual(5);
  });

  it('stays calm above 10 seconds and is absent without a timer', () => {
    const timed = makeView({
      options: { mode: 'standard', turnSeconds: 30 },
      roundDeadline: new Date(Date.now() + 25_000).toISOString(),
    });
    const { unmount } = renderApp(<Battle view={timed} />, {
      state: authedState({ match: timed }),
    });
    expect(screen.getByTestId('turn-timer').getAttribute('data-urgent')).toBe('false');
    unmount();
    const plain = makeView();
    renderApp(<Battle view={plain} />, { state: authedState({ match: plain }) });
    expect(screen.queryByTestId('turn-timer')).toBeNull();
  });

  it('shows the timer on the waiting pill once locked', () => {
    const view = makeView({
      yourLockedAction: 'fireball',
      options: { mode: 'standard', turnSeconds: 30 },
      roundDeadline: new Date(Date.now() + 20_000).toISOString(),
      players: [player(1, { locked: true }), player(2)],
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.getByTestId('pill-timer')).toBeTruthy();
  });
});

describe('battle screen phases and 2.1 state', () => {
  it('exposes the phase on the root: choose, locked and watch', () => {
    const choose = makeView();
    const { unmount } = renderApp(<Battle view={choose} />, {
      state: authedState({ match: choose }),
    });
    expect(screen.getByTestId('battle-screen').getAttribute('data-stage')).toBe('choose');
    unmount();

    const locked = makeView({
      yourLockedAction: 'fireball',
      players: [player(1, { locked: true }), player(2)],
    });
    const r2 = renderApp(<Battle view={locked} />, { state: authedState({ match: locked }) });
    expect(screen.getByTestId('battle-screen').getAttribute('data-stage')).toBe('locked');
    // The drawer is inert while collapsed so it cannot be tapped.
    expect(screen.getByTestId('action-panel').hasAttribute('inert')).toBe(true);
    r2.unmount();

    const watch = makeView();
    renderApp(<Battle view={watch} />, {
      state: authedState({
        match: watch,
        animating: true,
        latestResolution: { seq: 1, matchId: watch.matchId, resolution: makeResolution() },
      }),
    });
    expect(screen.getByTestId('battle-screen').getAttribute('data-stage')).toBe('watch');
  });

  it('shows the sudden death state and a pulsing hazard warning icon', () => {
    const view = makeView({
      suddenDeath: true,
      maxHealth: 60,
      hazardWarning: { hazardId: 'eruption', onRound: 5 },
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.getByTestId('battle-screen').getAttribute('data-sudden')).toBe('true');
    expect(screen.getByTestId('sudden-death-chip').textContent).toContain('Sudden Death');
    expect(screen.getByTestId('info-button').getAttribute('data-alert')).toBe('hazard');
    expect(screen.getByTestId('hazard-indicator')).toBeTruthy();
    // HP bars use the match's max health (quick duel = 60).
    expect(
      screen.getAllByRole('progressbar', { name: 'HP' })[0]?.getAttribute('aria-valuemax'),
    ).toBe('60');
  });

  it('puts hazards, combos, the opponent spellbook and match options in the info sheet only', () => {
    const view = makeView({
      arena: { id: 'volcanic_crater' },
      hazardWarning: { hazardId: 'eruption', onRound: 5 },
      options: { mode: 'quick', turnSeconds: 30 },
      players: [
        player(1),
        player(2, {
          loadout: [
            'fireball',
            'water_surge',
            'dodge',
            'stone_wall',
            'ice_shard',
            'counterspell',
            'shadow_drain',
          ],
        }),
      ],
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.queryByTestId('match-options')).toBeNull();
    expect(screen.queryByTestId('info-combos')).toBeNull();
    fireEvent.click(screen.getByTestId('info-button'));
    expect(screen.getByTestId('info-hazard-warning').textContent).toContain('round 5');
    expect(screen.getByTestId('info-hazard').textContent).toContain('Every 5th round');
    expect(screen.getByTestId('info-combos').textContent).toContain('Overload');
    expect(screen.getByTestId('opponent-spellbook').textContent).toContain('Water Surge');
    expect(screen.getByTestId('match-options').textContent).toBe('Quick Duel, 30s timer');
  });

  it('says the spellbook is not revealed when the loadout is hidden', () => {
    const view = makeView();
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    fireEvent.click(screen.getByTestId('info-button'));
    expect(screen.queryByTestId('opponent-spellbook')).toBeNull();
    expect(screen.getByTestId('info-spellbook').textContent).toContain('Not revealed yet');
  });

  it('shows at most one banner at a time', () => {
    const view = makeView();
    renderApp(<Battle view={view} />, {
      state: authedState({
        match: view,
        banners: [
          {
            id: 1,
            key: 'a',
            kind: 'combo',
            glyph: '💥',
            text: 'OVERLOAD +6',
            color: '#fa0',
            ms: 1500,
          },
          {
            id: 2,
            key: 'b',
            kind: 'hazard',
            glyph: '🌋',
            text: 'ERUPTION',
            color: '#f50',
            ms: 1500,
          },
        ],
      }),
    });
    expect(document.querySelectorAll('[data-banner="true"]')).toHaveLength(1);
    expect(screen.getByTestId('banner-combo').textContent).toContain('OVERLOAD');
  });
});
