import { useEffect, useState } from 'react';
import {
  ARENA_DISPLAY,
  CHARACTER_DISPLAY,
  type MatchSummary,
  type MatchView,
  type RoundResolutionView,
} from '@golu/shared';
import { useApp, useClient } from '../../app/context';
import { formatDuration } from '../../lib/format';
import { myPlayer, otherPlayer } from '../../state/reducer';
import { CharacterArt } from '../common/CharacterArt';
import { CountUp } from '../common/CountUp';
import { GameButton } from '../common/GameButton';
import { Icon } from '../common/Icon';
import { bluffsUsed, predictionStats } from '../battle/matchStats';
import { describeOutcome } from './outcome';
import { AwardsPanel } from './AwardsPanel';

export function Result({ view }: { view: MatchView }) {
  const { state, dispatch, api } = useApp();
  const client = useClient();
  const [fetched, setFetched] = useState<MatchSummary | null>(null);
  const [fetchedLog, setFetchedLog] = useState<RoundResolutionView[] | null>(null);
  const [busy, setBusy] = useState(false);
  const summary = state.result?.matchId === view.matchId ? state.result.summary : fetched;

  // After a page refresh the finish event is gone: fall back to the match history endpoint.
  useEffect(() => {
    const logComplete = state.log.length >= view.round && state.log[0]?.round === 1;
    if (state.result?.matchId === view.matchId && logComplete) return undefined;
    let live = true;
    void api.getMatch(view.matchId).then((r) => {
      if (!live || !r.ok) return;
      setFetched(r.data);
      setFetchedLog(r.data.roundLog);
    });
    return () => {
      live = false;
    };
  }, [api, state.result, state.log, view.matchId, view.round]);

  const me = myPlayer(view);
  const opp = otherPlayer(view);
  if (!me || !opp) return null;
  const names = [view.players[0].displayName, view.players[1]?.displayName ?? 'Player 2'] as const;
  const outcome = describeOutcome(view, summary, names);
  const statsFor = (slot: 1 | 2) => summary?.players.find((p) => p.slot === slot) ?? null;
  const reopened = state.lobby?.openMatch;
  const rematchJoinable =
    reopened && reopened.matchId !== view.matchId && reopened.status === 'setup';

  // Prediction stats come from the round events; only shown when the whole match log is known.
  const rounds =
    state.log.length >= view.round && state.log[0]?.round === 1 ? state.log : fetchedLog;
  const guesses = rounds ? predictionStats(rounds) : null;
  const arena = ARENA_DISPLAY[view.arena.id];

  const winnerSlot = outcome.kind === 'win' ? me.slot : outcome.kind === 'loss' ? opp.slot : null;

  return (
    <main className={`scene result result--${outcome.kind}`} data-testid="result-screen">
      <ResultFx kind={outcome.kind} />
      <header className="result__head">
        <h1
          className="result__banner"
          data-testid="result-outcome"
          data-outcome={outcome.kind}
          data-text={outcome.headline}
        >
          {outcome.headline}
        </h1>
        <p className="result__detail" data-testid="result-detail">
          {outcome.detail}
        </p>
      </header>

      <div className="result__players">
        {[me, opp].map((p) => {
          const st = statsFor(p.slot);
          const hp = p.combat?.health ?? st?.finalHealth ?? null;
          const isWinner = winnerSlot === p.slot;
          return (
            <section
              key={p.slot}
              className={`rplayer${isWinner ? ' is-winner' : ''}${
                winnerSlot !== null && !isWinner ? ' is-loser' : ''
              }${outcome.kind === 'draw' ? ' is-dizzy' : ''}`}
              data-testid={`result-player-${p.slot}`}
            >
              {isWinner && (
                <span className="rplayer__crown" aria-hidden="true">
                  <Icon name="crown" size={34} />
                </span>
              )}
              {outcome.kind === 'draw' && (
                <span className="rplayer__stars" aria-hidden="true">
                  <i>✦</i>
                  <i>✦</i>
                  <i>✦</i>
                </span>
              )}
              <div className="rplayer__art">
                {p.characterId && <CharacterArt id={p.characterId} size={92} idle={isWinner} />}
              </div>
              <div className="pedestal" aria-hidden="true" />
              <h2 className="rplayer__name">
                {p.displayName}
                {p.slot === view.yourSlot ? ' (you)' : ''}
              </h2>
              <p className="rplayer__char">
                {p.characterId ? CHARACTER_DISPLAY[p.characterId].name : 'No character'}
              </p>
              <dl className="rplayer__stats">
                <div>
                  <dt>Final health</dt>
                  <dd>
                    {hp === null ? (
                      <strong data-testid={`result-hp-${p.slot}`}>—</strong>
                    ) : (
                      <CountUp value={hp} testId={`result-hp-${p.slot}`} />
                    )}
                  </dd>
                </div>
                {guesses && (
                  <div data-testid={`result-guesses-${p.slot}`}>
                    <dt>Guesses right</dt>
                    <dd>
                      {guesses[p.slot - 1]?.made
                        ? `${guesses[p.slot - 1]?.correct ?? 0} of ${guesses[p.slot - 1]?.made ?? 0}`
                        : 'no guesses'}
                    </dd>
                  </div>
                )}
                {st && (
                  <>
                    <div data-testid={`result-bluffs-${p.slot}`}>
                      <dt>Bluffs used</dt>
                      <dd>{bluffsUsed(st)}</dd>
                    </div>
                    <div>
                      <dt>Damage dealt</dt>
                      <dd>
                        <CountUp value={st.damageDealt} testId={`result-dealt-${p.slot}`} />
                      </dd>
                    </div>
                    <div>
                      <dt>Damage received</dt>
                      <dd>
                        <CountUp value={st.damageReceived} testId={`result-received-${p.slot}`} />
                      </dd>
                    </div>
                  </>
                )}
              </dl>
            </section>
          );
        })}
      </div>

      <AwardsPanel
        awards={summary?.awards ?? view.awards}
        names={names}
        viewerSlot={view.yourSlot}
      />

      <p className="result__meta" data-testid="result-meta">
        {summary
          ? `${summary.rounds} rounds · ${formatDuration(summary.durationSeconds)}`
          : `Round ${view.round}`}
        {` · ${arena.glyph} ${arena.name}`}
      </p>

      <div className="result__actions">
        {me.rematchRequested ? (
          <GameButton
            variant="secondary"
            size="lg"
            data-testid="rematch-waiting"
            aria-disabled="true"
          >
            <Icon name="hourglass" size={22} /> Waiting for {opp.displayName}…
          </GameButton>
        ) : (
          <>
            {opp.rematchRequested && (
              <p className="rematch-ribbon" data-testid="rematch-incoming">
                {opp.displayName} wants a rematch!
              </p>
            )}
            <GameButton
              size="xl"
              pulse
              shine
              sfx="ui_pop"
              data-testid="rematch-button"
              disabled={busy}
              onClick={() => {
                setBusy(true);
                void client.requestRematch(view.matchId).then(() => {
                  setBusy(false);
                });
              }}
            >
              <Icon name="swords" size={26} />{' '}
              {opp.rematchRequested ? 'Accept rematch' : 'Request rematch'}
            </GameButton>
          </>
        )}
        {rematchJoinable && (
          <GameButton
            variant="success"
            size="lg"
            pulse
            data-testid="join-rematch"
            onClick={() => {
              void client.joinMatch(reopened.matchId);
            }}
          >
            Join the rematch
          </GameButton>
        )}
        <GameButton
          variant="ghost"
          data-testid="back-to-lobby"
          onClick={() => {
            dispatch({ type: 'result/dismiss', matchId: view.matchId });
          }}
        >
          Back to lobby
        </GameButton>
      </div>
    </main>
  );
}

const CONFETTI = Array.from({ length: 28 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: ((i * 13) % 20) / 10,
  dur: 2.6 + ((i * 7) % 15) / 10,
  hue: i % 5,
  rot: (i * 53) % 360,
}));
const RAIN = Array.from({ length: 24 }, (_, i) => ({
  left: (i * 41) % 100,
  delay: ((i * 17) % 12) / 10,
  dur: 0.7 + ((i * 5) % 6) / 10,
}));

/** Decorative outcome effects: rays and confetti (win), rain (loss). Pure CSS. */
function ResultFx({ kind }: { kind: 'win' | 'loss' | 'draw' | 'cancelled' }) {
  return (
    <div className={`resultfx resultfx--${kind}`} aria-hidden="true">
      {kind === 'win' && (
        <>
          <div className="resultfx__rays" />
          {CONFETTI.map((c, i) => (
            <i
              key={i}
              className={`confetti confetti--${c.hue}`}
              style={{
                left: `${c.left}%`,
                animationDelay: `${c.delay}s`,
                animationDuration: `${c.dur}s`,
                ['--rot' as string]: `${c.rot}deg`,
              }}
            />
          ))}
        </>
      )}
      {kind === 'loss' &&
        RAIN.map((r, i) => (
          <i
            key={i}
            className="raindrop"
            style={{
              left: `${r.left}%`,
              animationDelay: `${r.delay}s`,
              animationDuration: `${r.dur}s`,
            }}
          />
        ))}
    </div>
  );
}
