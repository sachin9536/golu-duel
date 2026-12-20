import type { RefObject } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { comboVisual } from '../src/game/hazardSpec';
import { modelFromView } from '../src/game/model';
import type { ArenaController } from '../src/game/types';
import { combatant, makeResolution, makeView, player } from './fixtures';

const controller: ArenaController = {
  playResolution: vi.fn(() => Promise.resolve()),
  setSnapshot: vi.fn(),
  setReducedMotion: vi.fn(),
  petCat: vi.fn(),
  destroy: vi.fn(),
};
const create = vi.fn<() => Promise<ArenaController>>();
vi.mock('../src/game/phaserArena', () => ({ createArenaController: () => create() }));

describe('arena model: soul fields', () => {
  it('maps overdrive, locked, health and the winner', () => {
    const view = makeView({
      phase: 'finished',
      status: 'completed',
      outcome: { kind: 'win', winnerSlot: 2, reason: 'knockout' },
      players: [
        player(1, {
          locked: true,
          combat: combatant('pyromancer', { health: 12, overdrive: true }),
        }),
        player(2),
      ],
    });
    const m = modelFromView(view);
    expect(m?.left).toMatchObject({
      overdrive: true,
      locked: true,
      health: 12,
      victor: false,
      defeated: true,
    });
    expect(m?.right).toMatchObject({ overdrive: false, victor: true, defeated: false });
  });

  it('nobody is the victor of a running match or a draw', () => {
    const m = modelFromView(makeView());
    expect(m?.left.victor).toBe(false);
    expect(m?.right.victor).toBe(false);
    const draw = modelFromView(
      makeView({ phase: 'finished', status: 'completed', outcome: { kind: 'draw' } }),
    );
    expect(draw?.left.victor).toBe(false);
    expect(draw?.right.victor).toBe(false);
  });
});

describe('melt and shock combo visuals', () => {
  it('have their own bursts, distinct from overload', () => {
    expect(comboVisual('melt', 5).burst).toBe('melt');
    expect(comboVisual('shock', 5).burst).toBe('shock');
    expect(comboVisual('overload', 5).burst).toBe('explosion');
    expect(
      new Set([
        comboVisual('melt', 5).tint,
        comboVisual('shock', 5).tint,
        comboVisual('overload', 5).tint,
      ]).size,
    ).toBe(3);
    expect(comboVisual('melt', 5).text).toBe('MELT! +5');
  });
});

describe('<Arena> cat extras', () => {
  it('exposes the controller through controllerOut and clears it on unmount', async () => {
    create.mockResolvedValue(controller);
    const { Arena } = await import('../src/game/Arena');
    const out: RefObject<ArenaController | null> = { current: null };
    const { unmount } = render(
      <Arena
        view={makeView()}
        resolution={null}
        viewerSlot={1}
        reducedMotion={false}
        controllerOut={out}
      />,
    );
    await waitFor(() => {
      expect(out.current).toBe(controller);
    });
    out.current?.petCat?.('self');
    expect(controller.petCat).toHaveBeenCalledWith('self');
    unmount();
    expect(out.current).toBeNull();
  });

  it('the DOM fallback cat is called Savita Billi and taps report the side', async () => {
    create.mockRejectedValue(new Error('no webgl'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { Arena } = await import('../src/game/Arena');
    const onCatTap = vi.fn();
    const view = makeView({
      players: [
        player(1, { combat: combatant('pyromancer', { billiCompanion: true }) }),
        player(2, { combat: combatant('frost_witch', { billiCompanion: true }) }),
      ],
    });
    render(
      <Arena
        view={view}
        resolution={{ seq: 1, resolution: makeResolution() }}
        viewerSlot={1}
        reducedMotion={false}
        onCatTap={onCatTap}
      />,
    );
    const cats = await screen.findAllByLabelText('Savita Billi the cat');
    expect(cats).toHaveLength(2);
    fireEvent.click(cats[0] as HTMLElement);
    fireEvent.click(cats[1] as HTMLElement);
    expect(onCatTap.mock.calls).toEqual([['self'], ['opponent']]);
  });
});
