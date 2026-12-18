import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ArenaController } from '../src/game/types';
import { makeResolution, makeView } from './fixtures';

const controller: ArenaController = {
  playResolution: vi.fn(() => Promise.resolve()),
  setSnapshot: vi.fn(),
  setReducedMotion: vi.fn(),
  destroy: vi.fn(),
};
const create = vi.fn<() => Promise<ArenaController>>();
vi.mock('../src/game/phaserArena', () => ({ createArenaController: () => create() }));

describe('<Arena>', () => {
  it('lazy-loads the controller, plays each resolution once, then shows the authoritative snapshot', async () => {
    create.mockResolvedValue(controller);
    const { Arena } = await import('../src/game/Arena');
    const view = makeView();
    const onDone = vi.fn();
    const { rerender, unmount } = render(
      <Arena
        view={view}
        resolution={null}
        viewerSlot={1}
        reducedMotion={false}
        onResolutionDone={onDone}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId('arena').getAttribute('data-mode')).toBe('phaser');
    });
    expect(controller.setSnapshot).toHaveBeenCalledWith(view);

    const next = makeView({ stateVersion: 2, round: 2 });
    const resolution = { seq: 1, matchId: view.matchId, resolution: makeResolution() };
    rerender(
      <Arena
        view={next}
        resolution={resolution}
        viewerSlot={1}
        reducedMotion={false}
        onResolutionDone={onDone}
      />,
    );
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith(1);
    });
    expect(controller.playResolution).toHaveBeenCalledTimes(1);
    expect(controller.playResolution).toHaveBeenCalledWith(resolution.resolution, 1);
    // The final state shown equals the server view.
    expect(vi.mocked(controller.setSnapshot).mock.calls.at(-1)?.[0]).toBe(next);

    // Re-rendering with the same resolution does not replay it.
    rerender(
      <Arena
        view={next}
        resolution={resolution}
        viewerSlot={1}
        reducedMotion={true}
        onResolutionDone={onDone}
      />,
    );
    expect(controller.playResolution).toHaveBeenCalledTimes(1);
    expect(controller.setReducedMotion).toHaveBeenCalledWith(true);

    unmount();
    expect(controller.destroy).toHaveBeenCalled();
  });

  it('falls back to a DOM arena when Phaser cannot start, and still acknowledges resolutions', async () => {
    create.mockRejectedValue(new Error('WebGL unavailable'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { Arena } = await import('../src/game/Arena');
    const onDone = vi.fn();
    render(
      <Arena
        view={makeView()}
        resolution={{ seq: 3, resolution: makeResolution() }}
        viewerSlot={1}
        reducedMotion={false}
        onResolutionDone={onDone}
      />,
    );
    await screen.findByTestId('arena-fallback');
    expect(screen.getByTestId('arena').getAttribute('data-mode')).toBe('fallback');
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledWith(3);
    });
  });
});
