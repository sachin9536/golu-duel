import { createInitialState } from '@golu/combat-engine';
import { describe, expect, it } from 'vitest';
import type { MatchBundle, MatchPlayerRow, RoundRow } from '../src/matches/repo.js';
import { buildLobbyState, buildMatchView } from '../src/matches/views.js';

const now = new Date('2026-01-01T00:00:00Z');
const u1 = {
  id: 'u1',
  username: 'a',
  slot: 1 as const,
  displayName: 'A',
  avatarId: 'default',
  catSkin: 'classic' as const,
};
const u2 = {
  id: 'u2',
  username: 'b',
  slot: 2 as const,
  displayName: 'B',
  avatarId: 'default',
  catSkin: 'royal' as const,
};

function player(userId: string, slot: number, characterId: string): MatchPlayerRow {
  return {
    matchId: 'm1',
    userId,
    slot,
    characterId,
    isReady: true,
    rematchRequested: false,
    finalHealth: null,
    damageDealt: 0,
    damageReceived: 0,
    actionCounts: {},
    loadoutJson: null,
  };
}

function bundle(): MatchBundle {
  const state = createInitialState(['pyromancer', 'frost_witch'], { arenaId: 'storm_temple' });
  const round: RoundRow = {
    matchId: 'm1',
    roundNumber: 1,
    phase: 'planning',
    p1Action: { actionId: 'lightning_bolt', prediction: 'defence' },
    p2Action: null,
    p1LockedAt: now,
    p2LockedAt: null,
    p1SubmissionId: 'SECRET-SUBMISSION-ID',
    p2SubmissionId: null,
    p1Taunted: true,
    p2Taunted: false,
    rngSeed: 'SECRET-RNG-SEED',
    rngDraws: null,
    stateBefore: state,
    stateAfter: null,
    createdAt: now,
    resolvedAt: null,
    deadlineAt: null,
  };
  return {
    match: {
      id: 'm1',
      status: 'active',
      playerOneId: 'u1',
      playerTwoId: 'u2',
      winnerId: null,
      isDraw: false,
      endReason: null,
      rulesVersion: '2.0.0',
      arenaId: 'storm_temple',
      optionsJson: {},
      currentRound: 1,
      stateVersion: 1,
      stateJson: state,
      rematchOf: null,
      createdAt: now,
      startedAt: now,
      completedAt: null,
    },
    players: [player('u1', 1, 'pyromancer'), player('u2', 2, 'frost_witch')],
    users: [u1, u2],
    round,
    lastResolved: null,
  };
}

const ctx = { isOnline: (id: string) => id === 'u1' };

describe('buildMatchView', () => {
  it('shows the viewer their own lock and the opponent only a boolean', () => {
    const own = buildMatchView(bundle(), 'u1', ctx);
    expect(own.yourLockedAction).toBe('lightning_bolt');
    expect(own.yourLockedPrediction).toBe('defence');
    expect(own.yourTauntUsed).toBe(true);
    expect(own.players[0].locked).toBe(true);

    const opp = buildMatchView(bundle(), 'u2', ctx);
    expect(opp.yourLockedAction).toBeNull();
    expect(opp.yourLockedPrediction).toBeNull();
    expect(opp.yourTauntUsed).toBe(false);
    expect(opp.arena).toEqual({ id: 'storm_temple' });
    expect(opp.roundEvent).toBeNull();
    expect(opp.players[1]?.catSkin).toBe('royal');
    expect(opp.players[0].catSkin).toBe('classic');
    expect(opp.players[0].locked).toBe(true);
    expect(opp.players[1]?.locked).toBe(false);
    expect(opp.yourSlot).toBe(2);
    expect(opp.players[0].online).toBe(true);
    expect(opp.players[1]?.online).toBe(false);
    const json = JSON.stringify(opp);
    for (const secret of [
      'SECRET-SUBMISSION-ID',
      'SECRET-RNG-SEED',
      'p1Action',
      'rngSeed',
      'stateBefore',
    ]) {
      expect(json).not.toContain(secret);
    }
    // The opponent's pending prediction (nor the word 'prediction') is never in their view.
    const withoutCatalogue = JSON.stringify({ ...opp, availableActions: [] });
    expect(withoutCatalogue).not.toContain('"defence"');
    expect(json).not.toContain('prediction"');
    // The opponent's chosen action appears nowhere in the opponent-facing view except as a
    // catalogue entry in their own availableActions list.
    // (Loadouts are public once a match is active, so they are excluded as well.)
    const hidden = {
      ...opp,
      availableActions: [],
      players: opp.players.map((p) => p && { ...p, loadout: null }),
    };
    expect(JSON.stringify(hidden)).not.toContain('lightning_bolt');
    expect(Object.keys(opp.players[0].combat ?? {}).sort()).toEqual(
      [
        'billiCompanion',
        'billiGuard',
        'characterId',
        'cooldowns',
        'health',
        'mana',
        'overdrive',
        'passive',
        'predictionReadyOnRound',
        'shield',
        'shields',
        'statuses',
        'ultimateCharge',
      ].sort(),
    );
  });

  it('uses a placeholder for an un-joined slot 1 and null for slot 2', () => {
    const b = bundle();
    b.match.status = 'setup';
    b.match.stateJson = null;
    b.round = null;
    b.players = [player('u2', 2, 'frost_witch')];
    const view = buildMatchView(b, 'u2', ctx);
    expect(view.players[0]).toMatchObject({ joined: false, slot: 1, userId: 'u1', combat: null });
    expect(view.players[1]).toMatchObject({ joined: true, slot: 2 });
    expect(view.phase).toBe('setup');
    expect(view.availableActions).toEqual([]);

    b.players = [player('u1', 1, 'pyromancer')];
    expect(buildMatchView(b, 'u1', ctx).players[1]).toBeNull();
    expect(() => buildMatchView(b, 'u2', ctx)).toThrow();
    const lobby = buildLobbyState([u1, u2], { match: b.match, players: b.players }, null, ctx);
    expect(lobby.openMatch).toMatchObject({ status: 'setup', createdBySlot: 1, joinedSlots: [1] });
  });
});
