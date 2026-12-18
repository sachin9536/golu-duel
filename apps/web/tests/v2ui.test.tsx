import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { getActionAvailability, createInitialState as engineState } from '@golu/combat-engine';
import { ActionPanel } from '../src/ui/battle/ActionPanel';
import { Battle } from '../src/ui/battle/Battle';
import { buildActionGroups } from '../src/ui/battle/actions';
import { CharacterSelect } from '../src/ui/CharacterSelect';
import { Settings } from '../src/ui/settings/Settings';
import { Result } from '../src/ui/result/Result';
import { bluffsUsed, predictionStats, roundEventsOf } from '../src/ui/battle/matchStats';
import {
  authedState,
  combatant,
  fakeApi,
  fakeClient,
  makeResolution,
  makeView,
  player,
  renderApp,
} from './fixtures';

vi.mock('../src/game/phaserArena', () => ({
  createArenaController: () => Promise.reject(new Error('no webgl in tests')),
}));

describe('v2 action cards', () => {
  it('lists bluffs in their own tab and puts the character ultimate next to Banka', () => {
    const view = makeView({
      availableActions: getActionAvailability(engineState(['pyromancer', 'frost_witch']), 0).map(
        (a) =>
          a.actionId === 'fake_ultimate'
            ? { ...a, available: false, reason: 'insufficient_charge' as const }
            : a,
      ),
    });
    const groups = buildActionGroups(view);
    expect(groups.map((g) => g.group)).toEqual([
      'spell',
      'defence',
      'signature',
      'golu_special',
      'bluff',
      'ultimate',
    ]);
    expect(groups.find((g) => g.group === 'bluff')?.entries.map((e) => e.actionId)).toEqual([
      'decoy_spell',
      'fake_ultimate',
      'spell_reflection',
    ]);
    expect(groups.find((g) => g.group === 'ultimate')?.entries.map((e) => e.actionId)).toEqual([
      'banka_yadav',
      'inferno',
    ]);
    const fake = groups.flatMap((g) => g.entries).find((e) => e.actionId === 'fake_ultimate');
    expect(fake?.keepsCharge).toBe(true);
    expect(fake?.costValue).toBe(100);
    expect(fake?.disabledReason).toContain('does not spend it');
  });

  it('shows BLUFF ribbons and the "does not spend it" note', () => {
    renderApp(<ActionPanel view={makeView()} />);
    expect(screen.getByTestId('bluff-decoy_spell').textContent).toBe('BLUFF');
    expect(screen.getByTestId('bluff-fake_ultimate')).toBeTruthy();
    expect(screen.queryByTestId('bluff-fireball')).toBeNull();
    expect(screen.getByTestId('keeps-charge-fake_ultimate').textContent).toContain(
      'needs 100, does not spend it',
    );
    expect(screen.getByTestId('action-inferno').textContent).toContain('Inferno');
  });
});

describe('prediction picker', () => {
  it('offers four categories plus No guess and shows cost and reward', () => {
    renderApp(<ActionPanel view={makeView()} />);
    for (const c of ['attack', 'defence', 'utility', 'ultimate'])
      expect(screen.getByTestId(`prediction-${c}`)).toBeTruthy();
    expect(screen.getByTestId('prediction-none').getAttribute('aria-pressed')).toBe('true');
    const text = screen.getByTestId('prediction-status').textContent;
    expect(text).toContain('+1 mana');
    expect(text).toContain('+2 mana, +10 charge');
  });

  it('adds the surcharge to the lock button and sends the guess', async () => {
    const client = fakeClient();
    renderApp(<ActionPanel view={makeView()} />, { client });
    fireEvent.click(screen.getByTestId('action-fireball'));
    expect(screen.getByTestId('lock-in').textContent).toContain('2 mana');
    fireEvent.click(screen.getByTestId('prediction-defence'));
    expect(screen.getByTestId('prediction-defence').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('lock-in').textContent).toContain('3 mana');
    fireEvent.click(screen.getByTestId('lock-in'));
    await waitFor(() => {
      expect(client.submitAction).toHaveBeenCalled();
    });
    const call = vi.mocked(client.submitAction).mock.calls[0];
    expect(call?.[1]).toBe('fireball');
    expect(call?.[2]).toBe('defence');
  });

  it('sends no guess by default', async () => {
    const client = fakeClient();
    renderApp(<ActionPanel view={makeView()} />, { client });
    fireEvent.click(screen.getByTestId('action-fireball'));
    fireEvent.click(screen.getByTestId('lock-in'));
    await waitFor(() => {
      expect(client.submitAction).toHaveBeenCalled();
    });
    expect(vi.mocked(client.submitAction).mock.calls[0]?.[2] ?? null).toBeNull();
  });

  it('is disabled with a reason on lockout', () => {
    const view = makeView({
      round: 2,
      players: [
        player(1, { combat: combatant('pyromancer', { predictionReadyOnRound: 4 }) }),
        player(2),
      ],
    });
    const client = fakeClient();
    renderApp(<ActionPanel view={view} />, { client });
    expect(screen.getByTestId('prediction-reason').textContent).toContain('until round 4');
    expect(screen.getByTestId('prediction-attack').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('prediction-attack'));
    expect(screen.getByTestId('prediction-attack').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('prediction-none').getAttribute('aria-pressed')).toBe('true');
  });

  it('is disabled when mana cannot cover the card plus the surcharge, and drops a stale guess', () => {
    const view = makeView({
      players: [player(1, { combat: combatant('pyromancer', { mana: 2 }) }), player(2)],
    });
    renderApp(<ActionPanel view={view} />);
    fireEvent.click(screen.getByTestId('prediction-attack'));
    expect(screen.getByTestId('prediction-attack').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('action-fireball')); // costs 2, +1 guess = 3 > 2 mana
    expect(screen.getByTestId('prediction-reason').textContent).toContain('Needs 3 mana');
    expect(screen.getByTestId('prediction-attack').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('lock-in').textContent).toContain('2 mana');
  });

  it('shows only your own locked guess and never the opponent’s', () => {
    const view = makeView({
      yourLockedAction: 'fireball',
      yourLockedPrediction: 'utility',
      players: [player(1, { locked: true }), player(2, { locked: true })],
    });
    const { container } = renderApp(<Battle view={view} />, {
      state: authedState({ match: view }),
    });
    expect(screen.getByTestId('own-prediction').textContent).toContain('Utility');
    expect(screen.getByTestId('prediction-status').textContent).toContain('Your guess: Utility');
    expect(screen.getByTestId('opponent-locked').textContent).not.toMatch(/guess/i);
    expect(container.querySelectorAll('[data-testid="own-prediction"]')).toHaveLength(1);
  });
});

describe('battle HUD v2', () => {
  it('shows the arena chip with a tap-to-explain modifier list', () => {
    const view = makeView({ arena: { id: 'volcanic_crater' } });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.queryByTestId('hud-explain')).toBeNull();
    fireEvent.click(screen.getByTestId('arena-chip'));
    expect(screen.getByTestId('arena-modifiers').textContent).toContain('Fire attacks +3 damage');
    expect(screen.getByTestId('hud-explain').textContent).toContain('Volcanic Crater');
    fireEvent.click(screen.getByTestId('hud-explain'));
    expect(screen.queryByTestId('hud-explain')).toBeNull();
  });

  it('counts down to the next round event when none is active', () => {
    const view = makeView({ round: 1 });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.queryByTestId('event-banner')).toBeNull();
    expect(screen.getByTestId('event-chip').getAttribute('aria-label')).toContain(
      'Next event in 2 rounds',
    );
    fireEvent.click(screen.getByTestId('event-chip'));
    expect(screen.getByTestId('event-next').textContent).toBe('Next event in 2 rounds');
  });

  it('announces the active round event in a banner', () => {
    const view = makeView({ round: 3, roundEvent: { id: 'elemental_surge', element: 'ice' } });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.getByTestId('event-banner').textContent).toContain('Elemental Surge: Ice');
    fireEvent.click(screen.getByTestId('event-chip'));
    expect(screen.getByTestId('hud-explain').textContent).toContain('+4 damage');
  });

  it('shows passive stack pips, Unbreakable and Elusive state with tap-to-explain', () => {
    const view = makeView({
      round: 2,
      players: [
        player(1, {
          combat: combatant('pyromancer', {
            passive: { stacks: 2, unbreakableUsed: false, elusiveRound: null },
          }),
        }),
        player(2, {
          characterId: 'earth_guardian',
          combat: combatant('earth_guardian', {
            passive: { stacks: 0, unbreakableUsed: true, elusiveRound: null },
          }),
        }),
      ],
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.getByTestId('passive-pips-1').getAttribute('data-stacks')).toBe('2');
    expect(screen.getByTestId('passive-pips-1').querySelectorAll('i.is-on')).toHaveLength(2);
    expect(screen.getByTestId('passive-state-2').textContent).toBe('Used');
    expect(screen.queryByTestId('passive-tip-1')).toBeNull();
    fireEvent.click(screen.getByTestId('passive-1'));
    expect(screen.getByTestId('passive-tip-1').textContent).toContain('Rising Flames');
  });

  it('shows Elusive when active and the guess state for both fighters', () => {
    const view = makeView({
      round: 2,
      players: [
        player(1, {
          characterId: 'shadow_mage',
          combat: combatant('shadow_mage', {
            passive: { stacks: 0, unbreakableUsed: false, elusiveRound: 2 },
            predictionReadyOnRound: 5,
          }),
        }),
        player(2),
      ],
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.getByTestId('passive-state-1').textContent).toContain('Elusive');
    expect(screen.getByTestId('prediction-state-1').textContent).toContain('round 5');
    expect(screen.getByTestId('prediction-state-2').getAttribute('data-ready')).toBe('true');
  });
});

describe('character select v2', () => {
  it('shows the server-chosen arena, passive and ultimate', () => {
    const view = makeView({
      status: 'setup',
      phase: 'setup',
      arena: { id: 'royal_palace' },
      availableActions: [],
    });
    renderApp(<CharacterSelect view={view} />);
    expect(screen.getByTestId('arena-name').textContent).toBe('Royal Palace');
    expect(screen.getByTestId('arena-flavour').textContent).toContain('Golden halls');
    expect(screen.getByTestId('arena-modifiers').textContent).toContain('Every new shield +4');
    expect(screen.getByTestId('character-passive').textContent).toContain('Rising Flames');
    expect(screen.getByTestId('character-passive').textContent).toContain('Heat');
    expect(screen.getByTestId('character-ultimate').textContent).toContain('Inferno');
    fireEvent.click(screen.getByTestId('character-card-earth_guardian'));
    expect(screen.getByTestId('character-passive').textContent).toContain('Unbreakable');
    expect(screen.getByTestId('character-ultimate').textContent).toContain('Titan');
  });
});

describe('settings v2', () => {
  it('saves master and music volume through the profile settings flow', async () => {
    const api = fakeApi();
    renderApp(<Settings />, { api });
    fireEvent.change(screen.getByTestId('settings-master-volume'), { target: { value: '40' } });
    fireEvent.change(screen.getByTestId('settings-music-volume'), { target: { value: '25' } });
    await waitFor(
      () => {
        expect(api.patchProfile).toHaveBeenCalledTimes(1);
      },
      { timeout: 2000 },
    );
    expect(vi.mocked(api.patchProfile).mock.calls[0]?.[0]).toEqual({
      settings: { masterVolume: 0.4, musicVolume: 0.25 },
    });
  });

  it('offers five selectable cat skins and persists the choice', async () => {
    const api = fakeApi();
    renderApp(<Settings />, { api });
    const group = screen.getByTestId('settings-cat-skin');
    expect(group.querySelectorAll('[role="radio"]')).toHaveLength(5);
    expect(group.getAttribute('data-value')).toBe('classic');
    expect(group.textContent).not.toMatch(/lock|unlock|buy/i);
    fireEvent.click(screen.getByTestId('cat-skin-royal'));
    await waitFor(() => {
      expect(api.patchProfile).toHaveBeenCalledWith({ settings: { catSkin: 'royal' } });
    });
    expect(screen.getByTestId('cat-skin-royal').getAttribute('aria-checked')).toBe('true');
  });
});

describe('match stats and result', () => {
  const resolution = makeResolution({
    round: 2,
    events: [
      { type: 'ACTION_REVEALED', player: 0, actionId: 'fireball', prediction: 'defence' },
      { type: 'ACTION_REVEALED', player: 1, actionId: 'dodge', prediction: null },
      {
        type: 'PREDICTION_RESOLVED',
        player: 0,
        predicted: 'defence',
        actual: 'defence',
        correct: true,
        foiledByDecoy: false,
        manaGained: 2,
        chargeGained: 10,
        readyOnRound: 1,
      },
      { type: 'ROUND_EVENT', round: 3, event: { id: 'chaos_round', element: null } },
    ],
  });

  it('derives prediction hit rate, bluffs and events only from real data', () => {
    const [a, b] = predictionStats([resolution]);
    expect(a).toEqual({ made: 1, correct: 1 });
    expect(b).toEqual({ made: 0, correct: 0 });
    expect(bluffsUsed({ actionCounts: { decoy_spell: 2, fireball: 5, fake_ultimate: 1 } })).toBe(3);
    expect(roundEventsOf([resolution])).toEqual([
      { round: 3, event: { id: 'chaos_round', element: null } },
    ]);
  });

  it('shows prediction hit rate and bluffs on the result screen', () => {
    const view = makeView({
      status: 'completed',
      phase: 'finished',
      round: 2,
      arena: { id: 'storm_temple' },
    });
    const state = authedState({
      match: view,
      log: [makeResolution({ round: 1 }), resolution],
      result: {
        matchId: view.matchId,
        leaderboard: { players: [], totalCompletedMatches: 0 },
        summary: {
          matchId: view.matchId,
          status: 'completed',
          endReason: 'knockout',
          winnerSlot: 1,
          isDraw: false,
          rounds: 2,
          durationSeconds: 60,
          startedAt: null,
          completedAt: null,
          arenaId: 'storm_temple',
          players: [
            {
              slot: 1,
              userId: 'user-1',
              displayName: 'Asha',
              characterId: 'pyromancer',
              finalHealth: 40,
              damageDealt: 60,
              damageReceived: 60,
              actionCounts: { decoy_spell: 2 },
            },
            {
              slot: 2,
              userId: 'user-2',
              displayName: 'Ravi',
              characterId: 'frost_witch',
              finalHealth: 0,
              damageDealt: 60,
              damageReceived: 100,
              actionCounts: {},
            },
          ],
        },
      },
    });
    renderApp(<Result view={view} />, { state });
    expect(screen.getByTestId('result-guesses-1').textContent).toContain('1 of 1');
    expect(screen.getByTestId('result-guesses-2').textContent).toContain('no guesses');
    expect(screen.getByTestId('result-bluffs-1').textContent).toContain('2');
    expect(screen.getByTestId('result-meta').textContent).toContain('Storm Temple');
  });
});
