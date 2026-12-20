import type { ReactNode } from 'react';
import { render } from '@testing-library/react';
import { vi } from 'vitest';
import {
  createInitialState as createEngineState,
  getActionAvailability,
  type CharacterId,
} from '@golu/combat-engine';
import type {
  CombatantView,
  LobbyState,
  MatchPlayerView,
  MatchView,
  RoundResolutionView,
  Slot,
} from '@golu/shared';
import { AppContext, type AppContextValue } from '../src/app/context';
import { AudioManager } from '../src/audio/audioManager';
import type { Api } from '../src/net/api';
import type { GameClient } from '../src/net/gameClient';
import {
  appReducer,
  createInitialState,
  type AppAction,
  type AppState,
} from '../src/state/reducer';

export function combatant(
  characterId: CharacterId,
  over: Partial<CombatantView> = {},
): CombatantView {
  return {
    characterId,
    health: 100,
    mana: 5,
    ultimateCharge: 0,
    shield: 0,
    shields: [],
    statuses: [],
    cooldowns: {},
    billiGuard: false,
    billiCompanion: false,
    passive: { stacks: 0, unbreakableUsed: false, elusiveRound: null },
    predictionReadyOnRound: 1,
    ...over,
  };
}

export function player(slot: Slot, over: Partial<MatchPlayerView> = {}): MatchPlayerView {
  const characterId = slot === 1 ? 'pyromancer' : 'frost_witch';
  return {
    slot,
    userId: `user-${slot}`,
    displayName: slot === 1 ? 'Asha' : 'Ravi',
    avatarId: 'star',
    characterId,
    ready: true,
    online: true,
    locked: false,
    rematchRequested: false,
    catSkin: 'classic',
    combat: combatant(characterId),
    loadout: null,
    ...over,
  };
}

export function makeView(over: Partial<MatchView> = {}): MatchView {
  const engine = createEngineState(['pyromancer', 'frost_witch']);
  return {
    matchId: '11111111-1111-4111-8111-111111111111',
    status: 'active',
    rulesVersion: '2.1.0',
    options: { mode: 'standard', turnSeconds: null },
    maxHealth: 100,
    suddenDeath: false,
    hazardWarning: null,
    roundDeadline: null,
    yourLoadout: null,
    stateVersion: 1,
    round: 1,
    phase: 'planning',
    yourSlot: 1,
    arena: { id: 'volcanic_crater' },
    roundEvent: null,
    players: [player(1), player(2)],
    yourLockedAction: null,
    yourLockedPrediction: null,
    availableActions: getActionAvailability(engine, 0),
    yourTauntUsed: false,
    lastResolution: null,
    outcome: null,
    rematchOf: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    startedAt: '2026-01-01T00:00:01.000Z',
    completedAt: null,
    ...over,
  };
}

export function makeLobby(over: Partial<LobbyState> = {}): LobbyState {
  return {
    players: [
      {
        id: 'user-1',
        username: 'asha',
        displayName: 'Asha',
        slot: 1,
        avatarId: 'star',
        online: true,
      },
      {
        id: 'user-2',
        username: 'ravi',
        displayName: 'Ravi',
        slot: 2,
        avatarId: 'moon',
        online: false,
      },
    ],
    openMatch: null,
    lastFinishedMatchId: null,
    ...over,
  };
}

export function makeResolution(over: Partial<RoundResolutionView> = {}): RoundResolutionView {
  return { round: 1, events: [], dialogue: [], ...over };
}

export function fakeClient(over: Partial<GameClient> = {}): GameClient {
  const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data });
  const view = makeView();
  return {
    connect: vi.fn(),
    disconnect: vi.fn(),
    resync: vi.fn(() => Promise.resolve()),
    createMatch: vi.fn(() => ok(view)),
    joinMatch: vi.fn(() => ok(view)),
    leaveMatch: vi.fn(() => ok(undefined)),
    selectCharacter: vi.fn(() => ok(view)),
    setReady: vi.fn(() => ok(view)),
    submitAction: vi.fn(() => ok({ duplicate: false, view })),
    sendTaunt: vi.fn(() => ok(undefined)),
    petCat: vi.fn(() => ok(undefined)),
    requestRematch: vi.fn(() => ok(view)),
    forfeit: vi.fn(() => ok(view)),
    ...over,
  };
}

const NOT_FOUND = { ok: false as const, status: 404, error: 'not_found', message: 'not available' };

export function fakeApi(over: Partial<Api> = {}): Api {
  return {
    login: vi.fn(() => Promise.resolve(NOT_FOUND)),
    logout: vi.fn(() => Promise.resolve({ ok: true as const, data: null })),
    me: vi.fn(() => Promise.resolve(NOT_FOUND)),
    getProfile: vi.fn(() => Promise.resolve(NOT_FOUND)),
    patchProfile: vi.fn(() => Promise.resolve(NOT_FOUND)),
    listTaunts: vi.fn(() => Promise.resolve({ ok: true as const, data: [] })),
    createTaunt: vi.fn(() => Promise.resolve(NOT_FOUND)),
    updateTaunt: vi.fn(() => Promise.resolve(NOT_FOUND)),
    deleteTaunt: vi.fn(() => Promise.resolve({ ok: true as const, data: null })),
    listMatches: vi.fn(() => Promise.resolve({ ok: true as const, data: [] })),
    getMatch: vi.fn(() => Promise.resolve(NOT_FOUND)),
    getStats: vi.fn(() => Promise.resolve(NOT_FOUND)),
    ...over,
  };
}

export function authedState(over: Partial<AppState> = {}): AppState {
  return {
    ...createInitialState(),
    auth: 'authenticated',
    user: { id: 'user-1', username: 'asha', displayName: 'Asha', slot: 1 },
    connection: 'connected',
    ...over,
  };
}

export interface HarnessOptions {
  state?: AppState;
  client?: GameClient | null;
  api?: Api;
  audio?: AudioManager;
  dispatch?: (a: AppAction) => void;
}

export function renderApp(ui: ReactNode, opts: HarnessOptions = {}) {
  const dispatched: AppAction[] = [];
  let state = opts.state ?? authedState();
  const value: AppContextValue = {
    get state() {
      return state;
    },
    dispatch: (a) => {
      dispatched.push(a);
      state = appReducer(state, a);
      opts.dispatch?.(a);
    },
    api: opts.api ?? fakeApi(),
    audio: opts.audio ?? new AudioManager({ createContext: () => null }),
    client: opts.client === undefined ? fakeClient() : opts.client,
    reducedMotion: true,
  };
  const result = render(<AppContext.Provider value={value}>{ui}</AppContext.Provider>);
  return { ...result, dispatched, value };
}
