import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Bar } from '../src/ui/common/Bar';
import { Battle } from '../src/ui/battle/Battle';
import { buildActionGroups } from '../src/ui/battle/actions';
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

  it('shows slim HP, mana and ultimate bars and one drawer row with every card group', () => {
    const view = makeView();
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.getAllByRole('progressbar', { name: 'Mana' })).toHaveLength(2);
    expect(screen.getAllByRole('progressbar', { name: 'Ultimate' })).toHaveLength(2);
    const row = screen.getByRole('group', { name: 'Your cards' });
    for (const g of buildActionGroups(view)) {
      expect(within(row).getByRole('group', { name: g.title })).toBeTruthy();
    }
    // No category tabs any more.
    expect(screen.queryByRole('button', { name: 'Spells' })).toBeNull();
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
