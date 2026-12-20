import { act, render, screen } from '@testing-library/react';
import { useEffect, useReducer, type Dispatch } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CombatEvent } from '@golu/combat-engine';
import { AppContext, type AppContextValue } from '../src/app/context';
import { AudioManager } from '../src/audio/audioManager';
import { appReducer, type AppAction, type AppState } from '../src/state/reducer';
import { clashFromEvents, popsFromEvents } from '../src/ui/battle/clash';
import { Battle } from '../src/ui/battle/Battle';
import { authedState, fakeApi, fakeClient, makeView } from './fixtures';
import type { GameClient } from '../src/net/gameClient';

const arena = vi.hoisted(() => ({
  seqs: [] as number[],
  petCat: vi.fn(),
  tap: null as null | ((side: 'self' | 'opponent') => void),
}));

vi.mock('../src/game/Arena', async () => {
  const React = await import('react');
  return {
    Arena: (props: {
      resolution: { seq: number } | null;
      onCatTap?: (side: 'self' | 'opponent') => void;
      controllerOut?: { current: unknown };
    }) => {
      arena.seqs.push(props.resolution?.seq ?? 0);
      arena.tap = props.onCatTap ?? null;
      if (props.controllerOut) props.controllerOut.current = { petCat: arena.petCat };
      return React.createElement('div', {
        'data-testid': 'arena-stub',
        'data-seq': props.resolution?.seq ?? 0,
      });
    },
  };
});

const REVEAL = (player: 0 | 1, actionId: string): CombatEvent =>
  ({ type: 'ACTION_REVEALED', player, actionId, prediction: null }) as CombatEvent;

const READ: CombatEvent = {
  type: 'PREDICTION_RESOLVED',
  player: 0,
  predicted: 'attack',
  actual: 'attack',
  correct: true,
  foiledByDecoy: false,
  manaGained: 1,
  chargeGained: 10,
  readyOnRound: 1,
};

let dispatchRef: Dispatch<AppAction> | null = null;
let stateRef: AppState | null = null;

function Harness({
  reduced,
  client,
  initial,
}: {
  reduced: boolean;
  client: GameClient;
  initial: AppState;
}) {
  const [state, dispatch] = useReducer(appReducer, initial);
  useEffect(() => {
    dispatchRef = dispatch;
    stateRef = state;
  });
  const value: AppContextValue = {
    state,
    dispatch,
    api: fakeApi(),
    audio: new AudioManager({ createContext: () => null }),
    client,
    reducedMotion: reduced,
  };
  return (
    <AppContext.Provider value={value}>
      {state.match ? <Battle view={state.match} /> : null}
    </AppContext.Provider>
  );
}

function mount(reduced: boolean, client: GameClient = fakeClient()) {
  const view = makeView();
  render(<Harness reduced={reduced} client={client} initial={authedState({ match: view })} />);
  return view;
}

function resolve(events: CombatEvent[], round = 1): void {
  const next = makeView({ stateVersion: 2, round: round + 1 });
  act(() => {
    dispatchRef?.({
      type: 'round/resolved',
      matchId: next.matchId,
      resolution: { round, events, dialogue: [] },
      view: next,
    });
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  arena.seqs.length = 0;
  arena.petCat.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('clash events', () => {
  it('reads both moves in slot order and words a timeout as HESITATE', () => {
    const info = clashFromEvents([REVEAL(0, 'fireball'), REVEAL(1, 'hesitate')]);
    expect(info?.sides[0].label).toBe('FIREBALL');
    expect(info?.sides[1].label).toBe('HESITATE');
    expect(info?.sides[1].hesitated).toBe(true);
    expect(clashFromEvents([REVEAL(0, 'fireball')])).toBeNull();
    expect(clashFromEvents([])).toBeNull();
  });

  it('builds comic pops: read first, then counter, reflect, dodge and mana steal', () => {
    const pops = popsFromEvents(3, [
      { type: 'MANA_STOLEN', thief: 1, victim: 0, amount: 1, gained: 1 },
      {
        type: 'COUNTERSPELL_SUCCESS',
        player: 0,
        cancelledPlayer: 1,
        cancelledActionId: 'fireball',
      },
      { type: 'ATTACK_DODGED', attacker: 0, defender: 1, actionId: 'fireball' },
      READ,
    ] as CombatEvent[]);
    expect(pops.map((p) => p.kind)).toEqual(['read', 'steal', 'counter', 'dodge']);
    expect(pops[0]?.text).toBe('READ LIKE A BOOK!');
    expect(pops.find((p) => p.kind === 'counter')?.text).toBe('beheni pagali hai tumhari');
    expect(pops.find((p) => p.kind === 'dodge')?.text).toBe('dosto ke sath hu, bahar hu');
    expect(pops.find((p) => p.kind === 'dodge')?.slot).toBe(2);
    expect(pops.find((p) => p.kind === 'steal')?.text).toBe('khushi bhut paise wali hai');
    const wrong = popsFromEvents(1, [{ ...READ, correct: false }]);
    expect(wrong).toEqual([]);
    const reflected = popsFromEvents(1, [
      { type: 'SPELL_REFLECTED', player: 1, attacker: 0, reflectedActionId: 'fireball', damage: 9 },
    ] as CombatEvent[]);
    expect(reflected[0]?.kind).toBe('reflect');
  });
});

describe('clash reveal gating', () => {
  it('shows the VS banner first, then hands the resolution to the arena, then never blocks', () => {
    mount(false);
    expect(screen.getByTestId('arena-stub').dataset.seq).toBe('0');
    resolve([REVEAL(0, 'fireball'), REVEAL(1, 'dodge')]);
    const banner = screen.getByTestId('clash-banner');
    expect(banner.textContent).toContain('FIREBALL');
    expect(banner.textContent).toContain('DODGE');
    expect(banner.textContent).toContain('VS');
    expect(banner.getAttribute('aria-label')).toMatch(/versus/);
    expect(screen.getByTestId('arena-stub').dataset.seq).toBe('0');
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('arena-stub').dataset.seq).toBe('0');
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(screen.queryByTestId('clash-banner')).toBeNull();
    expect(screen.getByTestId('arena-stub').dataset.seq).toBe('1');
    // The arena then finishes as usual and the screen goes back to choosing.
    act(() => dispatchRef?.({ type: 'animation/done' }));
    expect(stateRef?.animating).toBe(false);
  });

  it('calm mode keeps the reveal but shorter, with the calm class', () => {
    mount(true);
    resolve([REVEAL(0, 'fireball'), REVEAL(1, 'hesitate')]);
    const banner = screen.getByTestId('clash-banner');
    expect(banner.className).toContain('is-calm');
    expect(banner.textContent).toContain('HESITATE');
    act(() => {
      vi.advanceTimersByTime(750);
    });
    expect(screen.queryByTestId('clash-banner')).toBeNull();
    expect(screen.getByTestId('arena-stub').dataset.seq).toBe('1');
  });

  it('passes a resolution without two reveals straight through', () => {
    mount(false);
    resolve([]);
    expect(screen.queryByTestId('clash-banner')).toBeNull();
    expect(screen.getByTestId('arena-stub').dataset.seq).toBe('1');
  });

  it('releases at once if the app stops animating mid-reveal', () => {
    mount(false);
    resolve([REVEAL(0, 'fireball'), REVEAL(1, 'dodge')]);
    expect(screen.getByTestId('clash-banner')).toBeTruthy();
    act(() => dispatchRef?.({ type: 'animation/done' }));
    expect(screen.queryByTestId('clash-banner')).toBeNull();
    expect(screen.getByTestId('arena-stub').dataset.seq).toBe('1');
  });

  it('pops READ LIKE A BOOK and the catch-phrases while the resolution plays', () => {
    mount(false);
    resolve([
      REVEAL(0, 'fireball'),
      REVEAL(1, 'counterspell'),
      READ,
      {
        type: 'COUNTERSPELL_SUCCESS',
        player: 1,
        cancelledPlayer: 0,
        cancelledActionId: 'fireball',
      },
    ] as CombatEvent[]);
    expect(screen.queryByTestId('pop-read')).toBeNull();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(screen.getByTestId('pop-read').textContent).toContain('READ LIKE A BOOK!');
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(screen.getByTestId('pop-counter').textContent).toContain('beheni pagali hai tumhari');
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(screen.queryByTestId('pop-read')).toBeNull();
    expect(screen.queryByTestId('pop-counter')).toBeNull();
  });
});

describe('Pet Savita Billi wiring', () => {
  it('tells the server about your own tap only, and pets their cat when they pet it', () => {
    const client = fakeClient();
    const view = mount(false, client);
    act(() => arena.tap?.('self'));
    expect(client.petCat).toHaveBeenCalledWith(view.matchId);
    act(() => arena.tap?.('opponent'));
    expect(client.petCat).toHaveBeenCalledTimes(1);
    // Echo of your own pet: already shown by the arena.
    act(() => dispatchRef?.({ type: 'cat/petted', matchId: view.matchId, fromSlot: 1 }));
    expect(arena.petCat).not.toHaveBeenCalled();
    act(() => dispatchRef?.({ type: 'cat/petted', matchId: view.matchId, fromSlot: 2 }));
    expect(arena.petCat).toHaveBeenCalledWith('opponent');
    // A pet for another match is ignored.
    act(() => dispatchRef?.({ type: 'cat/petted', matchId: 'other', fromSlot: 2 }));
    expect(arena.petCat).toHaveBeenCalledTimes(1);
  });
});
