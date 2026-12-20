import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Award, LeaderboardView, MatchSummary, MatchView } from '@golu/shared';
import { Battle } from '../src/ui/battle/Battle';
import { GuessModal } from '../src/ui/battle/GuessModal';
import { AwardsPanel, awardHolder } from '../src/ui/result/AwardsPanel';
import { Result } from '../src/ui/result/Result';
import { authedState, combatant, makeView, player, renderApp } from './fixtures';

const board: LeaderboardView = { players: [], totalCompletedMatches: 1 };

const AWARDS: Award[] = [
  {
    id: 'brain_read',
    title: 'Brain Read',
    subtitle: 'Read 3 moves like a book',
    slot: 1,
    value: 3,
  },
  { id: 'biggest_scam', title: 'Biggest Scam', subtitle: 'Dodged 22 damage', slot: 2, value: 22 },
];

const summary = (awards?: Award[]): MatchSummary => ({
  matchId: makeView().matchId,
  status: 'completed',
  endReason: 'knockout',
  winnerSlot: 1,
  isDraw: false,
  rounds: 6,
  durationSeconds: 125,
  startedAt: null,
  completedAt: '2026-01-01T00:10:00.000Z',
  arenaId: 'storm_temple',
  players: [],
  ...(awards ? { awards } : {}),
});

describe('Overdrive chip', () => {
  it('shows OVERDRIVE (+1 MANA) only for the player in Overdrive, and explains it in the info sheet', () => {
    const view = makeView({
      players: [
        player(1, { combat: combatant('pyromancer', { health: 20, overdrive: true }) }),
        player(2),
      ],
    });
    renderApp(<Battle view={view} />, { state: authedState({ match: view }) });
    const chip = screen.getByTestId('overdrive-1');
    expect(chip.textContent).toContain('OVERDRIVE (+1 MANA)');
    expect(chip.getAttribute('aria-label')).toContain('Overdrive');
    expect(screen.queryByTestId('overdrive-2')).toBeNull();
    fireEvent.click(screen.getByTestId('info-button'));
    expect(screen.getByTestId('info-overdrive').textContent).toContain('25%');
    expect(screen.getByTestId('overdrive-state-1').textContent).toContain('Asha');
    expect(screen.getByTestId('info-billi-slash').textContent).toContain('Savita Billi');
  });

  it('shows no chip when the server flag is missing or false', () => {
    renderApp(<Battle view={makeView()} />, { state: authedState({ match: makeView() }) });
    expect(screen.queryByTestId('overdrive-1')).toBeNull();
    expect(screen.queryByTestId('overdrive-2')).toBeNull();
  });
});

describe('Free Read copy', () => {
  it('says guessing is free, with the reward, and mentions no penalty, mana cost or lockout', () => {
    renderApp(
      <GuessModal
        actionName="Fireball"
        busy={false}
        onPick={() => undefined}
        onBack={() => undefined}
      />,
    );
    const text = screen.getByTestId('prediction-picker').textContent;
    expect(text).toContain('guessing is free');
    expect(text).toContain('Correct: +1 mana, +10 ultimate charge');
    expect(text).toContain('nothing lost');
    expect(text).not.toMatch(/not enough mana|cooldown|lockout|no guess next round|\+1 mana \(/i);
  });
});

describe('Awards', () => {
  it('shows only earned awards with title, subtitle and who got them (you / opponent)', () => {
    const view = makeView({
      status: 'completed',
      phase: 'finished',
      outcome: { kind: 'win', winnerSlot: 1, reason: 'knockout' },
      players: [player(1), player(2)],
    });
    renderApp(<Result view={view} />, {
      state: authedState({
        match: view,
        result: { matchId: view.matchId, summary: summary(AWARDS), leaderboard: board },
      }),
    });
    expect(screen.getByTestId('award-brain_read').textContent).toContain('Brain Read');
    expect(screen.getByTestId('award-brain_read').textContent).toContain(
      'Read 3 moves like a book',
    );
    expect(screen.getByTestId('award-holder-brain_read').textContent).toContain('You (Asha)');
    expect(screen.getByTestId('award-holder-biggest_scam').textContent).toContain(
      'Opponent (Ravi)',
    );
    expect(screen.queryByTestId('award-zero_chill')).toBeNull();
  });

  it('falls back to the match view awards and renders nothing for old matches', () => {
    const base: Partial<MatchView> = {
      status: 'completed',
      phase: 'finished',
      outcome: { kind: 'win', winnerSlot: 1, reason: 'knockout' },
      players: [player(1), player(2)],
    };
    const withAwards = makeView({ ...base, awards: [AWARDS[0] as Award] });
    const first = renderApp(<Result view={withAwards} />, {
      state: authedState({
        match: withAwards,
        result: { matchId: withAwards.matchId, summary: summary(), leaderboard: board },
      }),
    });
    expect(screen.getByTestId('award-brain_read')).toBeTruthy();
    first.unmount();
    const old = makeView(base);
    renderApp(<Result view={old} />, {
      state: authedState({
        match: old,
        result: { matchId: old.matchId, summary: summary(), leaderboard: board },
      }),
    });
    expect(screen.queryByTestId('awards')).toBeNull();
  });

  it('caps at three cards, uses plain names outside a match, and handles an empty list', () => {
    const four: Award[] = [
      ...AWARDS,
      { id: 'zero_chill', title: 'Zero Chill', subtitle: 'x', slot: 1, value: 1 },
      { id: 'savitas_favorite', title: 'Fav', subtitle: 'y', slot: 2, value: 1 },
    ];
    const { container } = renderApp(
      <AwardsPanel awards={four} names={['Asha', 'Ravi']} viewerSlot={null} />,
    );
    expect(container.querySelectorAll('.award')).toHaveLength(3);
    expect(awardHolder(four[0] as Award, ['Asha', 'Ravi'], null)).toBe('Asha');
    const empty = renderApp(<AwardsPanel awards={[]} names={['A', 'B']} viewerSlot={1} />);
    expect(empty.container.querySelector('.awards')).toBeNull();
  });
});
