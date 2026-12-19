import { recommendedPicks } from '../src/ui/spellbook/logic';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { LeaderboardView, MatchSummary } from '@golu/shared';
import { CharacterSelect } from '../src/ui/CharacterSelect';
import { Lobby } from '../src/ui/Lobby';
import { History } from '../src/ui/history/History';
import { Result } from '../src/ui/result/Result';
import { describeOutcome } from '../src/ui/result/outcome';
import {
  authedState,
  fakeApi,
  fakeClient,
  makeLobby,
  makeView,
  player,
  renderApp,
} from './fixtures';

describe('Lobby', () => {
  it('shows both players with online state and a clear offline note', () => {
    renderApp(<Lobby />, { state: authedState({ lobby: makeLobby() }) });
    expect(screen.getByTestId('online-badge-1').getAttribute('data-online')).toBe('true');
    expect(screen.getByTestId('online-badge-2').getAttribute('data-online')).toBe('false');
    expect(screen.getByTestId('lobby-opponent-offline').textContent).toContain('Ravi is offline');
  });

  it('creates, joins and resumes matches', async () => {
    const client = fakeClient();
    const { unmount } = renderApp(<Lobby />, {
      state: authedState({ lobby: makeLobby() }),
      client,
    });
    fireEvent.click(screen.getByTestId('lobby-create'));
    await waitFor(() => {
      expect(client.createMatch).toHaveBeenCalled();
    });
    unmount();

    const open = {
      matchId: 'm1',
      status: 'setup' as const,
      createdBySlot: 2 as const,
      arenaId: 'storm_temple' as const,
      joinedSlots: [2 as const],
      round: 1,
      options: { mode: 'standard' as const, turnSeconds: null },
    };
    const j = renderApp(<Lobby />, {
      state: authedState({ lobby: makeLobby({ openMatch: open }) }),
      client,
    });
    fireEvent.click(screen.getByTestId('lobby-join'));
    await waitFor(() => {
      expect(client.joinMatch).toHaveBeenCalledWith('m1');
    });
    j.unmount();

    renderApp(<Lobby />, {
      state: authedState({
        lobby: makeLobby({ openMatch: { ...open, joinedSlots: [1, 2], status: 'active' } }),
      }),
      client,
    });
    expect(screen.getByTestId('lobby-resume')).toBeTruthy();
    expect(screen.queryByTestId('lobby-create')).toBeNull();
  });

  it('has entry points for history, leaderboard, settings and logout', () => {
    const { dispatched } = renderApp(<Lobby />, { state: authedState({ lobby: makeLobby() }) });
    fireEvent.click(screen.getByTestId('nav-history'));
    fireEvent.click(screen.getByTestId('nav-leaderboard'));
    fireEvent.click(screen.getByTestId('nav-settings'));
    expect(dispatched.map((a) => (a.type === 'nav/set' ? a.nav : a.type))).toEqual([
      'history',
      'leaderboard',
      'settings',
    ]);
    expect(screen.getByTestId('logout')).toBeTruthy();
  });
});

describe('CharacterSelect', () => {
  const setup = makeView({
    status: 'setup',
    phase: 'setup',
    players: [
      player(1, { characterId: null, ready: false, combat: null }),
      player(2, { combat: null }),
    ],
  });

  it('shows six character cards, selection and both players’ status', async () => {
    const client = fakeClient();
    renderApp(<CharacterSelect view={setup} />, { client });
    expect(screen.getAllByTestId(/^character-card-/)).toHaveLength(6);
    expect(screen.getByTestId('player-status-2').textContent).toContain('Frost Witch');
    fireEvent.click(screen.getByTestId('character-card-stormcaller'));
    await waitFor(() => {
      expect(client.selectCharacter).toHaveBeenCalledWith(setup.matchId, 'stormcaller');
    });
    expect(screen.getByTestId('ready-toggle').hasAttribute('disabled')).toBe(true);
  });

  it('toggles ready and can leave', async () => {
    const view = makeView({
      ...setup,
      players: [player(1, { ready: false, combat: null }), player(2, { combat: null })],
    });
    const client = fakeClient();
    renderApp(<CharacterSelect view={view} />, { client });
    fireEvent.click(screen.getByTestId('ready-toggle'));
    await waitFor(() => {
      expect(client.setReady).toHaveBeenCalledWith(
        view.matchId,
        true,
        recommendedPicks('pyromancer'),
      );
    });
    fireEvent.click(screen.getByTestId('leave-match'));
    await waitFor(() => {
      expect(client.leaveMatch).toHaveBeenCalledWith(view.matchId);
    });
  });
});

const summary: MatchSummary = {
  matchId: makeView().matchId,
  status: 'completed',
  endReason: 'knockout',
  winnerSlot: 1,
  isDraw: false,
  rounds: 6,
  durationSeconds: 125,
  startedAt: null,
  completedAt: '2026-01-01T00:10:00.000Z',
  arenaId: 'storm_temple',
  players: [
    {
      slot: 1,
      userId: 'user-1',
      displayName: 'Asha',
      characterId: 'pyromancer',
      finalHealth: 40,
      damageDealt: 100,
      damageReceived: 60,
      actionCounts: {},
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
};
const board: LeaderboardView = { players: [], totalCompletedMatches: 1 };

describe('Result', () => {
  const finished = makeView({
    status: 'completed',
    phase: 'finished',
    outcome: { kind: 'win', winnerSlot: 1, reason: 'knockout' },
    players: [player(1), player(2, { rematchRequested: true })],
  });

  it('shows outcome, stats and the incoming rematch request', () => {
    renderApp(<Result view={finished} />, {
      state: authedState({
        match: finished,
        result: { matchId: finished.matchId, summary, leaderboard: board },
      }),
    });
    expect(screen.getByTestId('result-outcome').textContent).toBe('Victory!');
    expect(screen.getByTestId('result-dealt-1').textContent).toBe('100');
    expect(screen.getByTestId('result-meta').textContent).toContain('6 rounds');
    expect(screen.getByTestId('rematch-incoming').textContent).toContain('Ravi wants a rematch');
    expect(screen.getByTestId('rematch-button').textContent).toContain('Accept rematch');
  });

  it('shows waiting after requesting, and goes back to the lobby', () => {
    const view = makeView({
      ...finished,
      players: [player(1, { rematchRequested: true }), player(2)],
    });
    const { dispatched } = renderApp(<Result view={view} />, {
      state: authedState({
        match: view,
        result: { matchId: view.matchId, summary, leaderboard: board },
      }),
    });
    expect(screen.getByTestId('rematch-waiting').textContent).toContain('Waiting for Ravi');
    fireEvent.click(screen.getByTestId('back-to-lobby'));
    expect(dispatched.at(-1)).toEqual({ type: 'result/dismiss', matchId: view.matchId });
  });

  it('describes win, loss, draw and forfeit', () => {
    const names = ['Asha', 'Ravi'] as const;
    const v = (outcome: ReturnType<typeof makeView>['outcome']) => makeView({ outcome });
    expect(
      describeOutcome(v({ kind: 'win', winnerSlot: 2, reason: 'knockout' }), null, names).kind,
    ).toBe('loss');
    expect(describeOutcome(v({ kind: 'draw' }), null, names).kind).toBe('draw');
    expect(
      describeOutcome(v({ kind: 'win', winnerSlot: 1, reason: 'forfeit' }), null, names).detail,
    ).toContain('Ravi forfeited');
    expect(
      describeOutcome(v({ kind: 'win', winnerSlot: 2, reason: 'forfeit' }), null, names).headline,
    ).toBe('You forfeited');
    expect(
      describeOutcome(makeView(), { ...summary, winnerSlot: null, isDraw: true }, names).kind,
    ).toBe('draw');
  });
});

describe('History', () => {
  it('lists completed matches, opens a round-by-round detail and shows the leaderboard', async () => {
    const detail = {
      ...summary,
      roundLog: [
        {
          round: 1,
          events: [
            {
              type: 'ACTION_REVEALED' as const,
              player: 0 as const,
              actionId: 'fireball' as const,
              prediction: null,
            },
            {
              type: 'ROUND_EVENT' as const,
              round: 3,
              event: { id: 'mana_storm' as const, element: null },
            },
          ],
          dialogue: [],
        },
      ],
    };
    const lb: LeaderboardView = {
      totalCompletedMatches: 1,
      players: [
        {
          userId: 'user-1',
          displayName: 'Asha',
          slot: 1,
          wins: 1,
          losses: 0,
          draws: 0,
          totalMatches: 1,
          winPercentage: 100,
          longestWinStreak: 1,
          currentWinStreak: 1,
          totalDamageDealt: 100,
          favouriteCharacter: 'pyromancer',
          mostUsedSpecial: 'khushi_steal',
        },
        {
          userId: 'user-2',
          displayName: 'Ravi',
          slot: 2,
          wins: 0,
          losses: 1,
          draws: 0,
          totalMatches: 1,
          winPercentage: 0,
          longestWinStreak: 0,
          currentWinStreak: 0,
          totalDamageDealt: 60,
          favouriteCharacter: null,
          mostUsedSpecial: null,
        },
      ],
    };
    const api = fakeApi({
      listMatches: vi.fn(() => Promise.resolve({ ok: true as const, data: [summary] })),
      getMatch: vi.fn(() => Promise.resolve({ ok: true as const, data: detail })),
      getStats: vi.fn(() => Promise.resolve({ ok: true as const, data: lb })),
    });
    renderApp(<History />, { api });
    const item = await screen.findByTestId('history-item');
    expect(item.textContent).toContain('Won');
    fireEvent.click(item);
    const rounds = await screen.findByTestId('history-rounds');
    expect(rounds.textContent).toContain('Asha used Fireball');
    expect(screen.getByTestId('history-arena').textContent).toContain('Storm Temple');
    expect(screen.getByTestId('history-events').textContent).toContain('Round 3: Mana Storm');
    fireEvent.click(screen.getByTestId('history-back'));
    fireEvent.click(screen.getByTestId('tab-leaderboard'));
    expect((await screen.findByTestId('lb-wins-1')).textContent).toBe('1');
    expect(screen.getByTestId('lb-winpct-1').textContent).toBe('100%');
    expect(screen.getByTestId('leaderboard-card-2')).toBeTruthy();
  });

  it('shows friendly error states when endpoints are missing', async () => {
    renderApp(<History />, {
      api: fakeApi({
        listMatches: vi.fn(() =>
          Promise.resolve({
            ok: false as const,
            status: 404,
            error: 'not_found',
            message: 'This feature is not available on the server yet.',
          }),
        ),
      }),
    });
    expect((await screen.findByTestId('history-error')).textContent).toContain('not available');
    fireEvent.click(screen.getByTestId('tab-leaderboard'));
    expect((await screen.findByTestId('leaderboard-error')).textContent).toContain('not available');
  });
});
