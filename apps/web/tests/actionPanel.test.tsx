import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActionPanel } from '../src/ui/battle/ActionPanel';
import { Battle } from '../src/ui/battle/Battle';
import { buildActionGroups } from '../src/ui/battle/actions';
import { authedState, fakeClient, makeView, player, renderApp } from './fixtures';

vi.mock('../src/game/phaserArena', () => ({
  createArenaController: () => Promise.reject(new Error('no webgl in tests')),
}));

describe('buildActionGroups', () => {
  it('groups actions and hides other characters’ signatures', () => {
    const groups = buildActionGroups(makeView());
    expect(groups.map((g) => g.title)).toEqual([
      'Spellbook',
      'Defence',
      'Signature',
      'Golu Specials',
      'Bluffs',
      'Ultimate',
    ]);
    const sig = groups.find((g) => g.group === 'signature');
    expect(sig?.entries.map((e) => e.actionId)).toEqual(['flame_burst']);
    const special = groups.find((g) => g.group === 'golu_special');
    expect(special?.entries.map((e) => e.actionId).sort()).toEqual([
      'billi_summon',
      'khushi_steal',
      'lallu_defence',
    ]);
  });

  it('words disabled reasons from the server availability data', () => {
    const view = makeView({
      round: 2,
      availableActions: makeView().availableActions.map((a) =>
        a.actionId === 'stone_wall'
          ? { ...a, available: false, reason: 'on_cooldown' as const, readyOnRound: 4 }
          : a.actionId === 'lightning_bolt'
            ? { ...a, available: false, reason: 'insufficient_mana' as const }
            : a,
      ),
    });
    const all = buildActionGroups(view).flatMap((g) => g.entries);
    expect(all.find((e) => e.actionId === 'stone_wall')?.disabledReason).toBe(
      'Ready in 2 rounds (round 4)',
    );
    expect(all.find((e) => e.actionId === 'stone_wall')?.cooldownLabel).toBe('Ready round 4');
    expect(all.find((e) => e.actionId === 'lightning_bolt')?.disabledReason).toContain(
      'Needs 3 mana',
    );
    expect(all.find((e) => e.actionId === 'banka_yadav')?.disabledReason).toContain('charge');
    expect(all.find((e) => e.actionId === 'fireball')?.disabledReason).toBeNull();
  });
});

describe('ActionPanel', () => {
  it('uses two-step select then lock-in and sends only the action id', async () => {
    const client = fakeClient();
    renderApp(<ActionPanel view={makeView()} />, { client });
    const lock = screen.getByTestId('lock-in');
    expect(lock.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(lock);
    expect(client.submitAction).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('action-fireball'));
    expect(client.submitAction).not.toHaveBeenCalled(); // selecting alone never submits
    expect(screen.getByTestId('action-fireball').getAttribute('aria-pressed')).toBe('true');
    expect(lock.textContent).toContain('Fireball');

    fireEvent.click(lock);
    // Lock In opens the guess window; nothing is sent until a choice is made there.
    expect(screen.getByTestId('prediction-picker')).toBeTruthy();
    expect(client.submitAction).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('prediction-none'));
    await waitFor(() => {
      expect(client.submitAction).toHaveBeenCalledTimes(1);
    });
    expect(vi.mocked(client.submitAction).mock.calls[0]?.[1]).toBe('fireball');
    expect(vi.mocked(client.submitAction).mock.calls[0]?.[2]).toBeNull();
  });

  it('cannot select a disabled action and shows why', () => {
    const view = makeView({
      availableActions: makeView().availableActions.map((a) =>
        a.actionId === 'lightning_bolt'
          ? { ...a, available: false, reason: 'insufficient_mana' as const }
          : a,
      ),
    });
    renderApp(<ActionPanel view={view} />);
    const btn = screen.getByTestId('action-lightning_bolt');
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('reason-lightning_bolt').textContent).toContain('Needs 3 mana');
  });

  it('shows the Dodge phrase and ultimate charge cost', () => {
    renderApp(<ActionPanel view={makeView()} />);
    expect(screen.getByTestId('action-dodge').textContent).toContain('dosto ke sath hu, bahar hu');
    expect(screen.getByTestId('action-banka_yadav').textContent).toContain('100 charge');
  });

  it('shows the locked state and the opponent-locked indicator', () => {
    const view = makeView({
      yourLockedAction: 'fireball',
      players: [player(1, { locked: true }), player(2, { locked: true })],
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    expect(screen.getByTestId('own-locked').textContent).toContain('Waiting for opponent');
    expect(screen.getByTestId('own-locked').textContent).toContain('Fireball');
    expect(screen.getByTestId('opponent-locked').textContent).toContain('Opponent has locked in');
    // Locked: nothing else can be chosen.
    fireEvent.click(screen.getByTestId('action-water_surge'));
    expect(screen.getByTestId('action-water_surge').getAttribute('aria-pressed')).toBe('false');
  });

  it('supports the optional keyboard shortcuts (1 selects, Enter locks)', async () => {
    const client = fakeClient();
    renderApp(<ActionPanel view={makeView()} />, { client });
    fireEvent.keyDown(window, { key: '1' });
    expect(screen.getByTestId('action-fireball').getAttribute('aria-pressed')).toBe('true');
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.click(screen.getByTestId('prediction-none'));
    await waitFor(() => {
      expect(client.submitAction).toHaveBeenCalled();
    });
  });
});

describe('hidden information', () => {
  it('never shows what the opponent picked before resolution', () => {
    const view = makeView({
      players: [player(1), player(2, { locked: true })],
    });
    const { container } = renderApp(<Battle view={view} />, {
      state: authedState({ match: view }),
    });
    expect(screen.getByTestId('opponent-locked')).toBeTruthy();
    const text = container.textContent;
    // The panel names the opponent's lock but no action name appears outside our own action list.
    const log = screen.getByTestId('combat-log').textContent;
    expect(log).not.toMatch(/used/);
    expect(screen.queryByTestId('own-locked')).toBeNull();
    expect(text).toContain('Opponent has locked in');
  });
});
