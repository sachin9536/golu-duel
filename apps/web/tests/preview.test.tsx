import { fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  ACTION_IDS,
  ARENA_IDS,
  createInitialState,
  previewAttack,
  type CharacterId,
  type MatchState,
  type PlayerIndex,
  type RoundEvent,
  type StatusId,
} from '@golu/combat-engine';
import type { CombatantView, MatchView } from '@golu/shared';
import { ActionPanel } from '../src/ui/battle/ActionPanel';
import { previewBadges, previewForViewer, previewStateFromView } from '../src/ui/battle/preview';
import { combatant, makeView, player, renderApp } from './fixtures';

function status(id: StatusId, source: PlayerIndex) {
  return { id, appliedRound: 1, expiresAfterRound: 3, sourcePlayer: source };
}

/** The public MatchView an engine state would be served as. */
function viewOf(state: MatchState, viewer: 1 | 2): MatchView {
  const cv = (i: 0 | 1): CombatantView => {
    const p = state.players[i];
    return {
      characterId: p.characterId,
      health: p.health,
      mana: p.mana,
      ultimateCharge: p.ultimateCharge,
      shield: 0,
      shields: p.shields,
      statuses: p.statuses,
      cooldowns: p.cooldowns,
      billiGuard: p.billiGuard,
      billiCompanion: p.billiCompanion,
      overdrive: p.overdrive,
      passive: p.passive,
      predictionReadyOnRound: p.predictionReadyOnRound,
    };
  };
  return makeView({
    arena: { id: state.arenaId },
    round: state.round,
    roundEvent: state.roundEvent,
    yourSlot: viewer,
    players: [
      player(1, { characterId: state.players[0].characterId, combat: cv(0) }),
      player(2, { characterId: state.players[1].characterId, combat: cv(1) }),
    ],
  });
}

const SURGE = (element: 'fire' | 'ice' | 'lightning' | 'water'): RoundEvent =>
  ({ id: 'elemental_surge', element }) satisfies RoundEvent;

function scenario(
  chars: [CharacterId, CharacterId],
  arena: (typeof ARENA_IDS)[number],
  edit: (s: MatchState) => void,
): MatchState {
  const s = createInitialState(chars, { arenaId: arena });
  edit(s);
  return s;
}

describe('previewAttack adapter parity (MatchView vs engine state)', () => {
  const states: MatchState[] = [
    ...ARENA_IDS.map((a) =>
      scenario(['pyromancer', 'frost_witch'], a, (s) => {
        s.round = 3;
        s.players[1].statuses = [status('frozen', 0), status('soaked', 0)];
        s.players[0].passive.stacks = 2;
      }),
    ),
    scenario(['stormcaller', 'shadow_mage'], 'moonlit_plains', (s) => {
      s.round = 4;
      s.roundEvent = SURGE('lightning');
      s.players[0].passive.stacks = 4;
      s.players[1].statuses = [status('soaked', 0), status('burning', 0)];
      s.players[1].billiGuard = true;
    }),
    scenario(['frost_witch', 'earth_guardian'], 'sunken_shrine', (s) => {
      s.round = 3;
      s.roundEvent = SURGE('ice');
      s.players[1].statuses = [status('frozen', 0)];
      s.players[0].passive.elusiveRound = 3;
    }),
    scenario(['shadow_mage', 'pyromancer'], 'royal_palace', (s) => {
      s.round = 5;
      s.players[0].passive.elusiveRound = 5;
      s.players[1].statuses = [status('soaked', 0)];
    }),
  ];

  it('gives the engine’s exact numbers for every action, both viewers, many scenarios', () => {
    let checked = 0;
    for (const state of states) {
      for (const viewer of [1, 2] as const) {
        const view = viewOf(state, viewer);
        const idx: PlayerIndex = viewer === 1 ? 0 : 1;
        for (const id of ACTION_IDS) {
          const expected = previewAttack(state, idx, id);
          const got = previewForViewer(view, id);
          expect(got, `${id} viewer ${viewer} ${state.arenaId}`).toEqual(expected);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });

  it('is null for cards that do not hit the opponent and before both characters are known', () => {
    const view = viewOf(createInitialState(['pyromancer', 'frost_witch']), 1);
    expect(previewForViewer(view, 'dodge')).toBeNull();
    expect(previewForViewer(view, 'fireball')?.damage).toBe(18);
    const noOpp = { ...view, players: [view.players[0], null] } as MatchView;
    expect(previewStateFromView(noOpp)).toBeNull();
    expect(previewForViewer(noOpp, 'fireball')).toBeNull();
  });

  it('flags Melt against a Frozen opponent with the combo name', () => {
    const s = scenario(['pyromancer', 'frost_witch'], 'moonlit_plains', (st) => {
      st.players[1].statuses = [status('frozen', 0)];
    });
    const p = previewForViewer(viewOf(s, 1), 'fireball');
    expect(p?.comboBonus).toBe(5);
    const badges = previewBadges(p!);
    expect(badges[0]).toMatchObject({ kind: 'combo', text: 'COMBO +5!' });
    expect(badges[0]?.label).toContain('Melt');
  });
});

describe('cards in the hand', () => {
  it('show the live damage, a glowing combo badge and screen-reader text; non-attacks stay plain', () => {
    const view = makeView({
      arena: { id: 'volcanic_crater' },
      players: [
        player(1),
        player(2, {
          combat: combatant('frost_witch', {
            statuses: [{ id: 'frozen', appliedRound: 1, expiresAfterRound: 3, sourcePlayer: 0 }],
          }),
        }),
      ],
    });
    renderApp(<ActionPanel view={view} />);
    const fireball = screen.getByTestId('action-fireball');
    const dmg = within(fireball).getByTestId('preview-dmg-fireball');
    // 18 base + 5 Melt + 3 Volcanic Crater fire bonus.
    expect(dmg.textContent).toBe('26');
    expect(within(fireball).getByTestId('preview-badge-fireball').textContent).toBe('COMBO +5!');
    const text = within(fireball).getByTestId('preview-text-fireball').textContent;
    expect(text).toContain('Deals 26 damage');
    expect(text).toContain('Melt combo');
    expect(text).toContain('Arena, +3');
    // Tapping the card explains it in the drawer without hover.
    fireEvent.click(fireball);
    expect(screen.getByTestId('preview-detail').textContent).toContain('26');
    // A defence card has no number.
    const dodge = screen.getByTestId('action-dodge');
    expect(within(dodge).queryByTestId('preview-dmg-dodge')).toBeNull();
  });

  it('shows an arena badge when only the arena boosts the hit', () => {
    renderApp(<ActionPanel view={makeView({ arena: { id: 'volcanic_crater' } })} />);
    const fireball = screen.getByTestId('action-fireball');
    expect(within(fireball).getByTestId('preview-dmg-fireball').textContent).toBe('21');
    expect(within(fireball).getByTestId('preview-badge-fireball').textContent).toBe('ARENA +3!');
  });
});
