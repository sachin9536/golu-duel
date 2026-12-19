import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Battle } from '../src/ui/battle/Battle';
import {
  combatant,
  fakeApi,
  authedState,
  fakeClient,
  makeResolution,
  makeView,
  player,
  renderApp,
} from './fixtures';

vi.mock('../src/game/phaserArena', () => ({
  createArenaController: () => Promise.reject(new Error('no webgl in tests')),
}));

describe('Battle screen', () => {
  const view = makeView({
    players: [
      player(1, {
        combat: combatant('pyromancer', {
          health: 72,
          mana: 6,
          ultimateCharge: 40,
          shield: 12,
          billiCompanion: true,
          statuses: [{ id: 'burning', appliedRound: 1, expiresAfterRound: 3, sourcePlayer: 1 }],
        }),
      }),
      player(2, { combat: combatant('frost_witch', { health: 55 }) }),
    ],
    lastResolution: makeResolution({
      events: [
        { type: 'ACTION_REVEALED', player: 0, actionId: 'fireball', prediction: null },
        {
          type: 'DAMAGE_DEALT',
          attacker: 0,
          target: 1,
          actionId: 'fireball',
          baseDamage: 18,
          modifiers: [{ kind: 'percent', source: 'frozen_bonus', value: 0.25 }],
          totalDamage: 23,
          absorbedByShield: 8,
          healthDamage: 15,
          healthAfter: 85,
        },
      ],
    }),
  });
  const state = () =>
    authedState({ match: view, log: view.lastResolution ? [view.lastResolution] : [] });

  it('shows both players’ bars, numbers, statuses and the Billi companion', () => {
    renderApp(<Battle view={view} />, { state: state() });
    expect(screen.getByTestId('hp-1').textContent).toBe('72');
    expect(screen.getByTestId('mana-1').textContent).toBe('6');
    expect(screen.getByTestId('charge-1').textContent).toBe('40');
    expect(screen.getByTestId('shield-1').textContent).toBe('12');
    expect(screen.getByTestId('hp-2').textContent).toBe('55');
    expect(screen.getByTestId('status-1-burning').getAttribute('aria-label')).toContain('Burning');
    // Billi lives in the info sheet now.
    fireEvent.click(screen.getByTestId('info-button'));
    expect(screen.getByTestId('billi-1')).toBeTruthy();
    expect(screen.getByTestId('player-name-2').textContent).toBe('Ravi');
  });

  it('renders the combat log with the explanation of modifiers and shields', () => {
    renderApp(<Battle view={view} />, { state: state() });
    const log = screen.getByTestId('combat-log').textContent;
    expect(log).toContain('Asha used Fireball');
    expect(log).toContain('+25% Frozen bonus');
    expect(log).toContain('absorbed 8 by shield');
  });

  it('forfeit needs a confirmation', async () => {
    const client = fakeClient();
    renderApp(<Battle view={view} />, { state: state(), client });
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByTestId('forfeit'));
    expect(client.forfeit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('forfeit-cancel'));
    expect(screen.queryByTestId('forfeit-dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More options' }));
    fireEvent.click(screen.getByTestId('forfeit'));
    fireEvent.click(screen.getByTestId('forfeit-confirm'));
    await waitFor(() => {
      expect(client.forfeit).toHaveBeenCalledWith(view.matchId);
    });
  });

  it('taunt menu lists catalogue phrases + enabled custom taunts, sends one, then locks', async () => {
    const client = fakeClient();
    const custom = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      text: '<i>Sorry bol do</i>',
      enabled: true,
      createdAt: 'x',
    };
    const off = {
      ...custom,
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      text: 'hidden',
      enabled: false,
    };
    const api = fakeApi({
      listTaunts: vi.fn(() => Promise.resolve({ ok: true as const, data: [custom, off] })),
    });
    const { dispatched } = renderApp(<Battle view={view} />, { state: state(), client, api });
    fireEvent.click(screen.getByTestId('taunt-button'));
    const menu = await screen.findByTestId('taunt-menu');
    expect(menu.textContent).toContain('pagal wagal ho kya');
    expect(menu.textContent).not.toContain('banka yadav attack!'); // automatic-only lines are not manual taunts
    await screen.findByTestId(`taunt-option-custom-${custom.id}`);
    expect(screen.queryByTestId(`taunt-option-custom-${off.id}`)).toBeNull();
    expect(menu.querySelector('i')).toBeNull(); // custom text is literal
    fireEvent.click(screen.getByTestId('taunt-option-pagal_wagal'));
    await waitFor(() => {
      expect(client.sendTaunt).toHaveBeenCalledWith(view, {
        kind: 'phrase',
        phraseId: 'pagal_wagal',
      });
    });
    await waitFor(() => {
      expect(dispatched.some((a) => a.type === 'taunt/received')).toBe(true);
    });
  });

  it('disables the taunt button once this round’s taunt is used', () => {
    const used = makeView({ ...view, yourTauntUsed: true });
    renderApp(<Battle view={used} />, { state: authedState({ match: used }) });
    expect(screen.getByTestId('taunt-button').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('taunt-button'));
    expect(screen.queryByTestId('taunt-menu')).toBeNull();
  });
});
