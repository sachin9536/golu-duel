import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SPELLBOOKS, DRAFT_POOL } from '@golu/combat-engine';
import type { ActionId } from '@golu/combat-engine';
import { CharacterSelect } from '../src/ui/CharacterSelect';
import {
  counterText,
  initialPicks,
  isComplete,
  lockedCards,
  recommendedPicks,
  sanitizeLoadout,
  togglePick,
} from '../src/ui/spellbook/logic';
import { fakeClient, makeView, player, renderApp } from './fixtures';

describe('spellbook logic', () => {
  it('recommended picks are the 7 defaults for every character', () => {
    for (const [c, book] of Object.entries(DEFAULT_SPELLBOOKS)) {
      const picks = recommendedPicks(c as keyof typeof DEFAULT_SPELLBOOKS);
      expect([...picks].sort()).toEqual([...book].sort());
      expect(isComplete(picks)).toBe(true);
    }
  });

  it('toggles cards, caps at 7 and ignores non-pool ids', () => {
    let picks = recommendedPicks('pyromancer');
    const extra = DRAFT_POOL.find((id) => !picks.includes(id));
    if (!extra) throw new Error('pool smaller than expected');
    expect(togglePick(picks, extra)).toEqual(picks);
    picks = togglePick(picks, picks[0] as ActionId);
    expect(picks).toHaveLength(6);
    expect(counterText(picks)).toBe('6/7');
    expect(isComplete(picks)).toBe(false);
    picks = togglePick(picks, extra);
    expect(picks).toContain(extra);
    expect(isComplete(picks)).toBe(true);
    expect(togglePick(picks, 'banka_yadav')).toEqual(picks);
  });

  it('sanitizes saved loadouts', () => {
    const ok = recommendedPicks('stormcaller');
    expect(sanitizeLoadout(ok)).toEqual(ok);
    expect(sanitizeLoadout(ok.slice(1))).toBeNull();
    expect(sanitizeLoadout([...ok.slice(1), ok[1]])).toBeNull();
    expect(sanitizeLoadout([...ok.slice(1), 'banka_yadav'])).toBeNull();
    expect(sanitizeLoadout(undefined)).toBeNull();
    expect(initialPicks('stormcaller', null)).toEqual(ok);
  });

  it('always-included cards are signature, ultimate and Banka', () => {
    const locked = lockedCards('pyromancer');
    expect(locked).toHaveLength(3);
    expect(locked).toContain('banka_yadav');
    expect(DRAFT_POOL.some((id) => locked.includes(id))).toBe(false);
  });
});

describe('CharacterSelect spellbook step', () => {
  const view = makeView({
    status: 'setup',
    phase: 'setup',
    players: [player(1, { ready: false, combat: null }), player(2, { combat: null })],
  });

  it('shows the counter, locks READY below 7 and submits the loadout', async () => {
    const client = fakeClient();
    renderApp(<CharacterSelect view={view} />, { client });
    fireEvent.click(screen.getByTestId('step-spellbook'));
    expect(screen.getByTestId('spellbook-counter').textContent).toBe('7/7');
    expect(screen.getAllByTestId(/^spell-locked-/)).toHaveLength(3);
    const first = recommendedPicks('pyromancer')[0] as ActionId;
    fireEvent.click(screen.getByTestId(`spell-${first}`));
    expect(screen.getByTestId('spellbook-counter').textContent).toBe('6/7');
    expect(screen.getByTestId('ready-toggle').hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByTestId('spellbook-recommended'));
    expect(screen.getByTestId('spellbook-counter').textContent).toBe('7/7');
    fireEvent.click(screen.getByTestId('ready-toggle'));
    await waitFor(() => {
      expect(client.setReady).toHaveBeenCalledWith(
        view.matchId,
        true,
        recommendedPicks('pyromancer'),
      );
    });
  });

  it('shows the arena hazard with its cadence', () => {
    renderApp(<CharacterSelect view={view} />, { client: fakeClient() });
    const hz = screen.getByTestId('arena-hazard').textContent;
    expect(hz).toContain('Eruption');
    expect(hz).toContain('every 5th round');
  });

  it('never renders the opponent loadout in setup', () => {
    const withOpp = makeView({
      ...view,
      players: [
        player(1, { ready: false, combat: null }),
        player(2, { combat: null, loadout: recommendedPicks('frost_witch') }),
      ],
    });
    renderApp(<CharacterSelect view={withOpp} />, { client: fakeClient() });
    fireEvent.click(screen.getByTestId('step-spellbook'));
    expect(screen.getByTestId('spellbook-counter').textContent).toBe('7/7');
    expect(screen.getByTestId('spellbook').textContent).not.toContain('Frost Witch');
  });
});
