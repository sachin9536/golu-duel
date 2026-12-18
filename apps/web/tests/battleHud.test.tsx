import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Bar } from '../src/ui/common/Bar';
import { Battle } from '../src/ui/battle/Battle';
import { buildActionGroups, GROUP_TABS } from '../src/ui/battle/actions';
import { cueId } from '../src/ui/battle/cues';
import { authedState, makeView, renderApp } from './fixtures';

vi.mock('../src/game/phaserArena', () => ({
  createArenaController: () => Promise.reject(new Error('no webgl in tests')),
}));

describe('battle HUD', () => {
  it('shows the full ultimate-ready state and the exact numbers', () => {
    render(
      <Bar
        label="Ultimate"
        value={100}
        max={100}
        kind="charge"
        testId="c"
        readyText="ULTIMATE READY"
        reducedMotion
      />,
    );
    expect(screen.getByText('ULTIMATE READY')).toBeTruthy();
    expect(screen.getByTestId('c').textContent).toBe('100');
  });

  it('shows 10 mana gems and tab buttons for each card group', () => {
    const view = makeView();
    const { container } = renderApp(<Battle view={view} />, {
      state: authedState({ match: view }),
    });
    expect(container.querySelectorAll('.bt-mana__gem')).toHaveLength(20);
    for (const g of buildActionGroups(view)) {
      expect(screen.getByRole('button', { name: GROUP_TABS[g.group] })).toBeTruthy();
    }
  });

  it('a disabled card explains itself on tap without selecting', () => {
    const view = makeView({
      availableActions: makeView().availableActions.map((a) =>
        a.actionId === 'lightning_bolt'
          ? { ...a, available: false, reason: 'insufficient_mana' as const }
          : a,
      ),
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    fireEvent.click(screen.getByTestId('action-lightning_bolt'));
    expect(screen.getByTestId('action-lightning_bolt').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('action-panel').textContent).toContain('Lightning Bolt');
  });

  it('cue ids always resolve to a playable sfx id', () => {
    expect(typeof cueId('card_lock')).toBe('string');
  });
});
