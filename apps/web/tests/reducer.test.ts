import { describe, expect, it } from 'vitest';
import type { LeaderboardView, MatchSummary } from '@golu/shared';
import { appReducer, createInitialState, screenOf, type AppState } from '../src/state/reducer';
import { authedState, makeLobby, makeResolution, makeView, player } from './fixtures';

const summary: MatchSummary = {
  matchId: '11111111-1111-4111-8111-111111111111',
  status: 'completed',
  endReason: 'knockout',
  winnerSlot: 1,
  isDraw: false,
  rounds: 4,
  durationSeconds: 90,
  startedAt: null,
  completedAt: null,
  players: [],
  arenaId: 'volcanic_crater',
};
const board: LeaderboardView = { players: [], totalCompletedMatches: 1 };

function reduce(state: AppState, ...actions: Parameters<typeof appReducer>[1][]): AppState {
  return actions.reduce(appReducer, state);
}

describe('screenOf', () => {
  it('walks login -> lobby -> select -> battle -> result', () => {
    expect(screenOf(createInitialState())).toBe('loading');
    expect(screenOf(reduce(createInitialState(), { type: 'auth/anonymous' }))).toBe('login');
    const authed = authedState();
    expect(screenOf(authed)).toBe('lobby');
    const setup = reduce(authed, {
      type: 'snapshot',
      snapshot: { lobby: makeLobby(), match: makeView({ status: 'setup', phase: 'setup' }) },
    });
    expect(screenOf(setup)).toBe('select');
    const active = reduce(setup, { type: 'match/state', view: makeView({ stateVersion: 2 }) });
    expect(screenOf(active)).toBe('battle');
    const finishedView = makeView({
      stateVersion: 3,
      status: 'completed',
      phase: 'finished',
      outcome: { kind: 'win', winnerSlot: 1, reason: 'knockout' },
    });
    const done = reduce(active, { type: 'match/state', view: finishedView });
    expect(screenOf(done)).toBe('result');
  });

  it('keeps the battle screen until the final animation ends, then shows the result', () => {
    const view = makeView({
      stateVersion: 5,
      status: 'completed',
      phase: 'finished',
      outcome: { kind: 'draw' },
    });
    let s = reduce(authedState({ match: makeView() }), {
      type: 'round/resolved',
      matchId: view.matchId,
      resolution: makeResolution(),
      view,
    });
    expect(s.animating).toBe(true);
    expect(screenOf(s)).toBe('battle');
    s = reduce(s, { type: 'animation/done' });
    expect(screenOf(s)).toBe('result');
  });

  it('returns to the lobby when the player leaves the result screen', () => {
    const view = makeView({ status: 'completed', phase: 'finished', outcome: { kind: 'draw' } });
    let s = authedState({ match: view });
    expect(screenOf(s)).toBe('result');
    s = reduce(s, { type: 'result/dismiss', matchId: view.matchId });
    expect(screenOf(s)).toBe('lobby');
  });

  it('routes to history, leaderboard and settings from the lobby', () => {
    const s = authedState();
    expect(screenOf(reduce(s, { type: 'nav/set', nav: 'history' }))).toBe('history');
    expect(screenOf(reduce(s, { type: 'nav/set', nav: 'leaderboard' }))).toBe('history');
    expect(screenOf(reduce(s, { type: 'nav/set', nav: 'settings' }))).toBe('settings');
  });

  it('logout resets to the login screen and drops match state', () => {
    const s = reduce(authedState({ match: makeView() }), { type: 'auth/logout' });
    expect(screenOf(s)).toBe('login');
    expect(s.match).toBeNull();
  });
});

describe('match state', () => {
  it('ignores stale views but accepts newer ones', () => {
    const base = authedState({ match: makeView({ stateVersion: 5, round: 3 }) });
    expect(
      reduce(base, { type: 'match/state', view: makeView({ stateVersion: 4, round: 2 }) }).match
        ?.round,
    ).toBe(3);
    expect(
      reduce(base, { type: 'match/state', view: makeView({ stateVersion: 6, round: 4 }) }).match
        ?.round,
    ).toBe(4);
  });

  it('round:resolved stores the authoritative view, log, dialogue bubbles and an animation ticket', () => {
    const view = makeView({ stateVersion: 2, round: 2 });
    const resolution = makeResolution({
      round: 1,
      dialogue: [
        {
          player: 1,
          phraseId: 'dosto_bahar',
          text: 'dosto ke sath hu, bahar hu',
          triggerEvent: 'DODGE_USED',
          animationId: 'smoke_portal',
          audioAssetId: null,
        },
      ],
    });
    const s = reduce(authedState({ match: makeView() }), {
      type: 'round/resolved',
      matchId: view.matchId,
      resolution,
      view,
    });
    expect(s.match).toBe(view);
    expect(s.log.map((r) => r.round)).toEqual([1]);
    expect(s.latestResolution?.seq).toBe(1);
    expect(s.bubbles).toHaveLength(1);
    expect(s.bubbles[0]).toMatchObject({ slot: 2, kind: 'dialogue' });
    // The same line arriving again as dialogue:triggered is de-duplicated.
    const again = reduce(s, {
      type: 'dialogue/line',
      matchId: view.matchId,
      round: 1,
      line: resolution.dialogue[0]!,
    });
    expect(again.bubbles).toHaveLength(1);
  });

  it('records opponent lock without revealing any action', () => {
    const s = reduce(authedState({ match: makeView() }), {
      type: 'opponent/locked',
      matchId: makeView().matchId,
      round: 1,
    });
    expect(s.match?.players[1]?.locked).toBe(true);
    expect(s.match?.players[0].locked).toBe(false);
    expect(s.match?.yourLockedAction).toBeNull();
    // A lock for another round is ignored.
    const other = reduce(authedState({ match: makeView() }), {
      type: 'opponent/locked',
      matchId: makeView().matchId,
      round: 9,
    });
    expect(other.match?.players[1]?.locked).toBe(false);
  });

  it('match:finished stores the summary and leaderboard', () => {
    const s = reduce(authedState({ match: makeView() }), {
      type: 'match/finished',
      matchId: summary.matchId,
      summary,
      leaderboard: board,
    });
    expect(s.result?.summary.rounds).toBe(4);
    expect(screenOf(s)).toBe('result');
  });

  it('rematch: a new match replaces the finished one and clears per-match state', () => {
    const finished = makeView({
      matchId: '11111111-1111-4111-8111-111111111111',
      status: 'completed',
      phase: 'finished',
      outcome: { kind: 'draw' },
      players: [player(1, { rematchRequested: true }), player(2)],
    });
    let s = authedState({ match: finished, log: [makeResolution()], bubbles: [] });
    s = reduce(s, {
      type: 'match/finished',
      matchId: finished.matchId,
      summary,
      leaderboard: board,
    });
    const next = makeView({
      matchId: '22222222-2222-4222-8222-222222222222',
      status: 'setup',
      phase: 'setup',
      rematchOf: finished.matchId,
    });
    s = reduce(s, { type: 'match/state', view: next });
    expect(screenOf(s)).toBe('select');
    expect(s.log).toEqual([]);
    expect(s.result).toBeNull();
  });

  it('snapshot with no match clears an unfinished match but keeps a finished result', () => {
    const lobby = makeLobby();
    expect(
      reduce(authedState({ match: makeView() }), {
        type: 'snapshot',
        snapshot: { lobby, match: null },
      }).match,
    ).toBeNull();
    const done = makeView({ status: 'completed', phase: 'finished', outcome: { kind: 'draw' } });
    expect(
      reduce(authedState({ match: done }), { type: 'snapshot', snapshot: { lobby, match: null } })
        .match,
    ).toBe(done);
  });

  it('presence updates lobby and match online flags', () => {
    const s = reduce(authedState({ lobby: makeLobby(), match: makeView() }), {
      type: 'presence',
      userId: 'user-2',
      online: false,
    });
    expect(s.lobby?.players.find((p) => p.id === 'user-2')?.online).toBe(false);
    expect(s.match?.players[1]?.online).toBe(false);
  });

  it('taunt:received becomes a taunt bubble (one per player per round)', () => {
    const t = {
      matchId: makeView().matchId,
      round: 1,
      fromSlot: 2 as const,
      text: 'Sorry bol do',
      phraseId: null,
      animationId: null,
      audioAssetId: null,
    };
    const s = reduce(
      authedState({ match: makeView() }),
      { type: 'taunt/received', taunt: t },
      { type: 'taunt/received', taunt: t },
    );
    expect(s.bubbles).toHaveLength(1);
    expect(s.bubbles[0]).toMatchObject({ kind: 'taunt', slot: 2, text: 'Sorry bol do' });
  });
});

describe('reducer: resync and missed finish', () => {
  it('keeps a running animation when the snapshot is the same state version', () => {
    const view = makeView();
    let state = appReducer(createInitialState(), { type: 'match/state', view });
    state = { ...state, animating: true };
    const same = appReducer(state, {
      type: 'snapshot',
      snapshot: { lobby: makeLobby(), match: view },
    });
    expect(same.animating).toBe(true);
    const newer = appReducer(state, {
      type: 'snapshot',
      snapshot: { lobby: makeLobby(), match: { ...view, stateVersion: view.stateVersion + 1 } },
    });
    expect(newer.animating).toBe(false);
  });

  it('shows a completed match recovered after a missed match:finished', () => {
    const view = makeView();
    const forfeited: MatchSummary = {
      ...summary,
      matchId: view.matchId,
      winnerSlot: 2,
      endReason: 'forfeit',
    };
    let state = appReducer(createInitialState(), { type: 'match/state', view });
    state = appReducer(state, { type: 'snapshot', snapshot: { lobby: makeLobby(), match: null } });
    expect(state.match).toBeNull();
    state = appReducer(state, { type: 'match/recovered', view, summary: forfeited });
    expect(state.match).toMatchObject({
      status: 'completed',
      phase: 'finished',
      outcome: { kind: 'win', winnerSlot: 2, reason: 'forfeit' },
    });
    expect(screenOf({ ...state, auth: 'authenticated' })).toBe('result');
  });
});

describe('v2 match fields', () => {
  it('keeps arena, round event and own prediction from the view, and clears the prediction on a new round', () => {
    const view = makeView({
      arena: { id: 'frozen_tundra' },
      roundEvent: { id: 'mana_storm', element: null },
      yourLockedAction: 'fireball',
      yourLockedPrediction: 'defence',
    });
    let s = appReducer(authedState(), { type: 'match/state', view });
    expect(s.match?.arena.id).toBe('frozen_tundra');
    expect(s.match?.yourLockedPrediction).toBe('defence');
    s = appReducer(s, { type: 'round/started', matchId: view.matchId, round: view.round + 1 });
    expect(s.match?.yourLockedPrediction).toBeNull();
    expect(s.match?.yourLockedAction).toBeNull();
  });
});
