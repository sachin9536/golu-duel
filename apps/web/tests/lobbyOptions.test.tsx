import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Lobby } from '../src/ui/Lobby';
import { authedState, fakeClient, makeLobby, renderApp } from './fixtures';

describe('Lobby match options', () => {
  it('defaults to Standard / no timer and creates with the chosen options', async () => {
    const client = fakeClient();
    renderApp(<Lobby />, { state: authedState({ lobby: makeLobby() }), client });
    expect(screen.getByTestId('opt-mode-standard').getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('opt-timer-off').getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByTestId('lobby-create'));
    await waitFor(() => {
      expect(client.createMatch).toHaveBeenCalledWith({ mode: 'standard', turnSeconds: null });
    });
  });

  it('sends Quick Duel and a 30s timer when toggled', async () => {
    const client = fakeClient();
    renderApp(<Lobby />, { state: authedState({ lobby: makeLobby() }), client });
    fireEvent.click(screen.getByTestId('opt-mode-quick'));
    fireEvent.click(screen.getByTestId('opt-timer-30'));
    expect(screen.getByTestId('opt-mode-summary').textContent).toContain('60');
    fireEvent.click(screen.getByTestId('lobby-create'));
    await waitFor(() => {
      expect(client.createMatch).toHaveBeenCalledWith({ mode: 'quick', turnSeconds: 30 });
    });
  });

  it('shows the joiner the creator’s options before joining', () => {
    const open = {
      matchId: 'm1',
      status: 'setup' as const,
      createdBySlot: 2 as const,
      arenaId: 'storm_temple' as const,
      joinedSlots: [2 as const],
      round: 1,
      options: { mode: 'quick' as const, turnSeconds: 30 as const },
    };
    renderApp(<Lobby />, { state: authedState({ lobby: makeLobby({ openMatch: open }) }) });
    expect(screen.getByTestId('lobby-match-options').textContent).toContain(
      'Quick Duel, 30s timer',
    );
    expect(screen.queryByTestId('match-options')).toBeNull();
  });
});
