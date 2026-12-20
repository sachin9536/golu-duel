import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  AckResponse,
  MatchSummary,
  ActionAck,
  ActionSubmitPayload,
  LobbySnapshot,
  MatchView,
} from '@golu/shared';
import { ActionSubmitSchema } from '@golu/shared';
import { createGameClient } from '../src/net/gameClient';
import type { Lifecycle, ServerHandlers, SocketPort } from '../src/net/port';
import type { AppAction } from '../src/state/reducer';
import { makeLobby, makeResolution, makeView } from './fixtures';

function makePort() {
  let handlers: ServerHandlers | null = null;
  let life: Lifecycle | null = null;
  const submits: ActionSubmitPayload[] = [];
  const state = {
    failNextSubmit: false,
    snapshot: { lobby: makeLobby(), match: makeView() } as LobbySnapshot,
  };
  const view = (): MatchView => makeView();
  const never = (): Promise<never> => Promise.reject(new Error('unused'));
  const port: SocketPort = {
    connected: true,
    bind(h, l) {
      handlers = h;
      life = l;
    },
    open: vi.fn(),
    close: vi.fn(),
    lobbyJoin: () => Promise.resolve({ ok: true, data: state.snapshot }),
    matchReconnect: () => Promise.resolve({ ok: true, data: state.snapshot }),
    matchCreate: () => Promise.resolve({ ok: true, data: view() }),
    matchJoin: () => Promise.resolve({ ok: true, data: view() }),
    matchLeave: () => Promise.resolve({ ok: true }),
    characterSelect: never,
    playerReady: never,
    actionSubmit: (p): Promise<AckResponse<ActionAck>> => {
      submits.push(p);
      if (state.failNextSubmit) {
        state.failNextSubmit = false;
        return Promise.reject(new Error('ack timeout'));
      }
      return Promise.resolve({
        ok: true,
        data: {
          duplicate: false,
          view: makeView({ yourLockedAction: p.actionId, stateVersion: 2 }),
        },
      });
    },
    tauntSend: () => Promise.resolve({ ok: true }),
    catPet: () => Promise.resolve({ ok: true }),
    rematchRequest: never,
    matchForfeit: never,
  };
  return {
    port,
    submits,
    state,
    handlers: () => {
      if (!handlers) throw new Error('not bound');
      return handlers;
    },
    life: () => {
      if (!life) throw new Error('not bound');
      return life;
    },
  };
}

function setup(extra: Partial<Parameters<typeof createGameClient>[0]> = {}) {
  const h = makePort();
  const actions: AppAction[] = [];
  const audio = { playSfx: vi.fn(), playDialogue: vi.fn(() => Promise.resolve()) };
  const client = createGameClient({
    port: h.port,
    dispatch: (a) => actions.push(a),
    audio,
    isOnline: () => true,
    ...extra,
  });
  return { ...h, client, actions, audio };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('GameClient', () => {
  it('sends a schema-valid submissionId and only identifiers (no numbers)', async () => {
    const { client, submits } = setup();
    const res = await client.submitAction(makeView(), 'fireball');
    expect(res.ok).toBe(true);
    expect(submits).toHaveLength(1);
    expect(ActionSubmitSchema.safeParse(submits[0]).success).toBe(true);
    expect(Object.keys(submits[0] ?? {}).sort()).toEqual([
      'actionId',
      'matchId',
      'round',
      'submissionId',
    ]);
  });

  it('sends the optional prediction and mints a new submissionId when it changes', async () => {
    const { client, submits } = setup();
    await client.submitAction(makeView(), 'fireball', 'defence');
    expect(ActionSubmitSchema.safeParse(submits[0]).success).toBe(true);
    expect(submits[0]?.prediction).toBe('defence');
    await client.submitAction(makeView(), 'fireball', 'attack');
    expect(submits[1]?.submissionId).not.toBe(submits[0]?.submissionId);
    await client.submitAction(makeView({ round: 2 }), 'fireball');
    expect('prediction' in (submits[2] ?? {})).toBe(false);
  });

  it('reuses the submissionId when retrying the same submission and mints a new one otherwise', async () => {
    const { client, submits, state } = setup();
    state.failNextSubmit = true;
    const first = await client.submitAction(makeView(), 'fireball');
    expect(first.ok).toBe(false);
    await client.submitAction(makeView(), 'fireball');
    expect(submits[1]?.submissionId).toBe(submits[0]?.submissionId);
    await client.submitAction(makeView({ round: 2 }), 'fireball');
    expect(submits[2]?.submissionId).not.toBe(submits[0]?.submissionId);
  });

  it('retries a lost submission after reconnect with the same submissionId', async () => {
    const { client, submits, state, life, actions } = setup();
    state.failNextSubmit = true;
    await client.submitAction(makeView(), 'water_surge');
    expect(submits).toHaveLength(1);
    // Reconnect: the server snapshot still shows nothing locked for this round.
    life().onConnect();
    await flush();
    await flush();
    expect(submits).toHaveLength(2);
    expect(submits[1]?.submissionId).toBe(submits[0]?.submissionId);
    expect(actions.some((a) => a.type === 'snapshot')).toBe(true);
  });

  it('does not resubmit after reconnect if the server already locked the action', async () => {
    const { client, submits, state, life } = setup();
    state.failNextSubmit = true;
    await client.submitAction(makeView(), 'water_surge');
    state.snapshot = {
      lobby: makeLobby(),
      match: makeView({ yourLockedAction: 'water_surge', stateVersion: 2 }),
    };
    life().onConnect();
    await flush();
    await flush();
    expect(submits).toHaveLength(1);
  });

  it('tracks connection status without ever forfeiting', async () => {
    const { life, actions, port } = setup();
    life().onDisconnect('transport close');
    life().onReconnectAttempt();
    life().onConnectError();
    const statuses = actions.flatMap((a) => (a.type === 'connection/changed' ? [a.status] : []));
    // Before the first successful connect a failed attempt is still "connecting".
    expect(statuses).toEqual(['reconnecting', 'reconnecting', 'connecting']);
    expect(port.close).not.toHaveBeenCalled();
    life().onConnect();
    await flush();
    expect(actions.some((a) => a.type === 'connection/changed' && a.status === 'connected')).toBe(
      true,
    );
  });

  it('routes server events to reducer actions and plays effects', () => {
    const { handlers, actions, audio } = setup();
    const view = makeView({ stateVersion: 3 });
    handlers()['round:resolved']({
      matchId: view.matchId,
      resolution: makeResolution({
        events: [
          {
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
          },
        ],
      }),
      view,
    });
    handlers()['opponent:action-locked']({ matchId: view.matchId, round: 1 });
    handlers()['player:disconnected']({ userId: 'user-2' });
    expect(actions.map((a) => a.type)).toEqual(['round/resolved', 'opponent/locked', 'presence']);
    expect(audio.playSfx).toHaveBeenCalledWith('impact_fire', expect.any(Number));
  });

  it('reports a network failure when the ack times out', async () => {
    const { client, state } = setup();
    state.failNextSubmit = true;
    const res = await client.submitAction(makeView(), 'fireball');
    expect(res).toMatchObject({ ok: false, error: { code: 'network' } });
  });
});

describe('GameClient reliability', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reconnects with backoff after a server-initiated disconnect and re-checks the session', async () => {
    vi.useFakeTimers();
    const onAuthProblem = vi.fn();
    const { life, port } = setup({ onAuthProblem });
    (port as { connected: boolean }).connected = false;
    life().onDisconnect('io server disconnect');
    expect(onAuthProblem).toHaveBeenCalled();
    expect(port.open).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(port.open).toHaveBeenCalledTimes(1);
  });

  it('retries itself after a middleware-rejected handshake, but not when unauthenticated', async () => {
    vi.useFakeTimers();
    const { life, port } = setup();
    (port as { connected: boolean }).connected = false;
    life().onConnectError({ message: 'unauthenticated', active: false });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(port.open).not.toHaveBeenCalled();
    life().onConnectError({ message: 'server_error', active: false });
    await vi.advanceTimersByTimeAsync(1000);
    expect(port.open).toHaveBeenCalledTimes(1);
    // socket.io is still retrying by itself: no manual retry.
    life().onConnectError({ message: 'websocket error', active: true });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(port.open).toHaveBeenCalledTimes(1);
  });

  it('forwards match options and the spellbook loadout per the 2.1 contract', async () => {
    const { client, port } = setup();
    const create = vi.fn(() => Promise.resolve({ ok: true as const, data: makeView() }));
    const ready = vi.fn(() => Promise.resolve({ ok: true as const, data: makeView() }));
    port.matchCreate = create;
    port.playerReady = ready;
    await client.createMatch();
    expect(create).toHaveBeenLastCalledWith({});
    await client.createMatch({ mode: 'quick', turnSeconds: 30 });
    expect(create).toHaveBeenLastCalledWith({ options: { mode: 'quick', turnSeconds: 30 } });
    await client.setReady('m1', false);
    expect(ready).toHaveBeenLastCalledWith({ matchId: 'm1', ready: false });
    const loadout = ['fireball', 'dodge'] as never;
    await client.setReady('m1', true, loadout);
    expect(ready).toHaveBeenLastCalledWith({ matchId: 'm1', ready: true, loadout });
  });

  it('ignores late replies and timers once disconnected', async () => {
    const { client, actions, state, port } = setup();
    let release: (v: AckResponse<MatchView>) => void = () => undefined;
    port.matchCreate = () =>
      new Promise((resolve) => {
        release = resolve;
      });
    state.snapshot = { lobby: makeLobby(), match: null };
    const inflight = client.createMatch();
    client.disconnect();
    release({ ok: true, data: makeView() });
    await inflight;
    expect(actions).toEqual([]);
  });

  it('only reports connected after a snapshot was applied, retrying failed syncs', async () => {
    vi.useFakeTimers();
    const { life, actions, port, state } = setup();
    let calls = 0;
    port.matchReconnect = () => {
      calls += 1;
      return calls < 3
        ? Promise.resolve({ ok: false, error: { code: 'internal_error', message: 'x' } })
        : Promise.resolve({ ok: true, data: state.snapshot });
    };
    port.lobbyJoin = () =>
      Promise.resolve({ ok: false, error: { code: 'internal_error', message: 'x' } });
    life().onConnect();
    await vi.advanceTimersByTimeAsync(0);
    expect(actions.some((a) => a.type === 'connection/changed' && a.status === 'connected')).toBe(
      false,
    );
    await vi.advanceTimersByTimeAsync(5000);
    expect(actions.some((a) => a.type === 'snapshot')).toBe(true);
    expect(actions.some((a) => a.type === 'connection/changed' && a.status === 'connected')).toBe(
      true,
    );
  });

  it('recovers a match that finished while disconnected', async () => {
    const active = makeView({ status: 'active' });
    const summary = {
      matchId: active.matchId,
      status: 'completed',
      isDraw: false,
      winnerSlot: 2,
      endReason: 'knockout',
      completedAt: '2026-01-01T00:00:00Z',
    } as unknown as MatchSummary;
    const { life, actions, state } = setup({
      getMatch: () => active,
      fetchSummary: () => Promise.resolve(summary),
    });
    state.snapshot = { lobby: makeLobby(), match: null };
    life().onConnect();
    await flush();
    await flush();
    const recovered = actions.find((a) => a.type === 'match/recovered');
    expect(recovered).toMatchObject({ type: 'match/recovered', summary });
    const idx = (t: string) => actions.findIndex((a) => a.type === t);
    expect(idx('snapshot')).toBeLessThan(idx('match/recovered'));
  });
});
