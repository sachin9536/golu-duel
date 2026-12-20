import { useCallback, useEffect, useState } from 'react';
import {
  CHARACTER_DISPLAY,
  ACTION_DISPLAY,
  ARENA_DISPLAY,
  roundEventTitle,
  type LeaderboardView,
  type MatchDetail,
  type MatchSummary,
} from '@golu/shared';
import { useApp } from '../../app/context';
import { formatDate, formatDuration } from '../../lib/format';
import { formatEvent } from '../battle/formatEvent';
import { roundEventsOf } from '../battle/matchStats';
import { CharacterArt } from '../common/CharacterArt';
import { GameButton } from '../common/GameButton';
import { Icon } from '../common/Icon';
import { AwardsPanel } from '../result/AwardsPanel';

type Tab = 'matches' | 'leaderboard';

function resultLabel(m: MatchSummary, mySlot: number): string {
  if (m.isDraw) return 'Draw';
  if (m.winnerSlot === null) return m.status === 'abandoned' ? 'Abandoned' : 'No result';
  const suffix = m.endReason === 'forfeit' ? ' (forfeit)' : '';
  return m.winnerSlot === mySlot ? `Won${suffix}` : `Lost${suffix}`;
}

function resultTone(m: MatchSummary, mySlot: number): 'win' | 'loss' | 'draw' | 'none' {
  if (m.isDraw) return 'draw';
  if (m.winnerSlot === null) return 'none';
  return m.winnerSlot === mySlot ? 'win' : 'loss';
}

function Portraits({ m }: { m: MatchSummary }) {
  return (
    <span className="portraits" aria-hidden="true">
      {m.players.slice(0, 2).map((p, i) => (
        <span key={p.slot} className="portraits__item">
          {p.characterId ? (
            <CharacterArt
              id={p.characterId}
              size={44}
              variant="portrait"
              facing={i === 0 ? 'right' : 'left'}
            />
          ) : (
            <span className="portraits__none">?</span>
          )}
        </span>
      ))}
    </span>
  );
}

function MatchRow({ m, mySlot, onOpen }: { m: MatchSummary; mySlot: number; onOpen: () => void }) {
  const tone = resultTone(m, mySlot);
  return (
    <li>
      <button
        type="button"
        className={`history-item history-item--${tone}`}
        data-testid="history-item"
        data-match-id={m.matchId}
        onClick={onOpen}
      >
        <Portraits m={m} />
        <span className="history-item__main">
          <span className="history-item__players">
            {m.players
              .map(
                (p) =>
                  `${p.displayName}${p.characterId ? ` (${CHARACTER_DISPLAY[p.characterId].name})` : ''}`,
              )
              .join(' vs ')}
          </span>
          <span className="history-item__meta">
            {formatDate(m.completedAt ?? m.startedAt)} · {m.rounds} rounds ·{' '}
            {formatDuration(m.durationSeconds)}
          </span>
        </span>
        <span className={`rstamp rstamp--${tone} history-item__result`}>
          {resultLabel(m, mySlot)}
        </span>
      </button>
    </li>
  );
}

function MatchDetailView({ id, onBack }: { id: string; onBack: () => void }) {
  const { api } = useApp();
  const [detail, setDetail] = useState<MatchDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void api.getMatch(id).then((r) => {
      if (!live) return;
      if (r.ok) setDetail(r.data);
      else setError(r.message);
    });
    return () => {
      live = false;
    };
  }, [api, id]);

  const a = detail?.players.find((p) => p.slot === 1)?.displayName ?? 'Player 1';
  const b = detail?.players.find((p) => p.slot === 2)?.displayName ?? 'Player 2';
  return (
    <section className="scroll-card" data-testid="history-detail">
      <GameButton variant="ghost" data-testid="history-back" onClick={onBack}>
        <Icon name="back" size={20} /> Back to matches
      </GameButton>
      {error !== null && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!detail && error === null && <p className="muted">Loading match…</p>}
      {detail && (
        <>
          <h2 className="scroll-card__title">
            {a} vs {b}
          </h2>
          <p className="muted">
            {formatDate(detail.completedAt ?? detail.startedAt)} · {detail.rounds} rounds ·{' '}
            {formatDuration(detail.durationSeconds)}
          </p>
          <p className="muted" data-testid="history-arena">
            Arena: {ARENA_DISPLAY[detail.arenaId ?? 'moonlit_plains'].glyph}{' '}
            {ARENA_DISPLAY[detail.arenaId ?? 'moonlit_plains'].name}
            {detail.arenaId === null ? ' (before arenas existed)' : ''}
          </p>
          {roundEventsOf(detail.roundLog).length > 0 && (
            <ul className="stat-list" data-testid="history-events" aria-label="Round events">
              {roundEventsOf(detail.roundLog).map((n) => (
                <li key={n.round}>
                  Round {n.round}: {roundEventTitle(n.event)}
                </li>
              ))}
            </ul>
          )}
          <AwardsPanel awards={detail.awards} names={[a, b]} viewerSlot={null} />
          <ul className="stat-list timeline-stats">
            {detail.players.map((p) => (
              <li key={p.slot}>
                <strong>{p.displayName}</strong>:{' '}
                {p.characterId ? CHARACTER_DISPLAY[p.characterId].name : '—'}, final health{' '}
                {p.finalHealth ?? '—'}, dealt {p.damageDealt}, received {p.damageReceived}
              </li>
            ))}
          </ul>
          <div className="timeline" data-testid="history-rounds">
            {detail.roundLog.map((r) => (
              <div key={r.round} className="log-round timeline__round">
                <span className="timeline__node" aria-hidden="true">
                  {r.round}
                </span>
                <h4>Round {r.round}</h4>
                <ul>
                  {r.events
                    .map((e) => formatEvent(e, [a, b]))
                    .filter((l) => !l.minor)
                    .map((l, i) => (
                      <li key={i} className={`log-line log-line--${l.tone}`}>
                        {l.text}
                      </li>
                    ))}
                </ul>
                {r.dialogue.map((d, i) => (
                  <p key={i} className="muted">
                    💬 {d.player === 0 ? a : b}: “{d.text}”
                  </p>
                ))}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function Leaderboard({ data }: { data: LeaderboardView }) {
  const top = [...data.players].sort((x, y) => y.wins - x.wins);
  const leaderId = top[0] && top[0].wins > (top[1]?.wins ?? -1) ? top[0].userId : null;
  return (
    <div data-testid="leaderboard">
      <p className="lb-total">
        {data.totalCompletedMatches} completed{' '}
        {data.totalCompletedMatches === 1 ? 'match' : 'matches'}
      </p>
      <div className="leader-grid">
        {data.players.map((p) => {
          const isLeader = p.userId === leaderId;
          return (
            <section
              key={p.userId}
              className={`podium${isLeader ? ' is-leader' : ''}`}
              data-testid={`leaderboard-card-${p.slot}`}
            >
              {isLeader && (
                <span className="podium__crown" aria-hidden="true">
                  <Icon name="crown" size={44} />
                </span>
              )}
              {p.favouriteCharacter && (
                <span className="podium__portrait" aria-hidden="true">
                  <CharacterArt id={p.favouriteCharacter} size={64} facing="right" />
                </span>
              )}
              <h3 className="podium__name">{p.displayName}</h3>
              <div className="podium__big">
                <span className="podium__bignum" data-testid={`lb-wins-${p.slot}`}>
                  {p.wins}
                </span>
                <span className="podium__biglabel">Wins</span>
              </div>
              <div className="podium__streak" aria-label={`Longest streak ${p.longestWinStreak}`}>
                {Array.from({ length: Math.min(p.longestWinStreak, 6) }, (_, i) => (
                  <Icon key={i} name="flame" size={20} />
                ))}
                <span>{p.longestWinStreak}</span>
              </div>
              <dl className="stats">
                <div>
                  <dt>Losses</dt>
                  <dd data-testid={`lb-losses-${p.slot}`}>{p.losses}</dd>
                </div>
                <div>
                  <dt>Draws</dt>
                  <dd>{p.draws}</dd>
                </div>
                <div>
                  <dt>Win rate</dt>
                  <dd data-testid={`lb-winpct-${p.slot}`}>{p.winPercentage}%</dd>
                </div>
                <div>
                  <dt>Matches</dt>
                  <dd>{p.totalMatches}</dd>
                </div>
                <div>
                  <dt>Longest streak</dt>
                  <dd>{p.longestWinStreak}</dd>
                </div>
                <div>
                  <dt>Total damage</dt>
                  <dd>{p.totalDamageDealt}</dd>
                </div>
                <div className="stat--wide">
                  <dt>Favourite character</dt>
                  <dd>
                    {p.favouriteCharacter ? CHARACTER_DISPLAY[p.favouriteCharacter].name : '—'}
                  </dd>
                </div>
                <div className="stat--wide">
                  <dt>Most-used special</dt>
                  <dd>{p.mostUsedSpecial ? ACTION_DISPLAY[p.mostUsedSpecial].name : '—'}</dd>
                </div>
              </dl>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function History() {
  const { state, dispatch, api } = useApp();
  const [tab, setTab] = useState<Tab>(state.nav === 'leaderboard' ? 'leaderboard' : 'matches');
  const [matches, setMatches] = useState<MatchSummary[] | null>(null);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [board, setBoard] = useState<LeaderboardView | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exhausted, setExhausted] = useState(false);
  const mySlot = state.user?.slot ?? 1;

  useEffect(() => {
    let live = true;
    void api.listMatches(20).then((r) => {
      if (!live) return;
      if (r.ok) {
        setMatches(r.data);
        setExhausted(r.data.length < 20);
      } else setMatchesError(r.message);
    });
    void api.getStats().then((r) => {
      if (!live) return;
      if (r.ok) setBoard(r.data);
      else setBoardError(r.message);
    });
    return () => {
      live = false;
    };
  }, [api]);

  const loadMore = useCallback(async (): Promise<void> => {
    const last = matches?.[matches.length - 1];
    const before = last?.completedAt ?? last?.startedAt ?? undefined;
    if (!before) return;
    setLoadingMore(true);
    const r = await api.listMatches(20, before);
    setLoadingMore(false);
    if (r.ok) {
      setMatches((prev) => [...(prev ?? []), ...r.data]);
      setExhausted(r.data.length < 20);
    }
  }, [api, matches]);

  return (
    <main className="scene history" data-testid="history-screen">
      <header className="scene__head">
        <GameButton
          variant="secondary"
          className="btn--round"
          aria-label="Back to the lobby"
          data-testid="nav-back"
          onClick={() => {
            dispatch({ type: 'nav/set', nav: 'main' });
          }}
        >
          <Icon name="back" size={26} />
        </GameButton>
        <h1 className="scene__title">Duel Chronicle</h1>
      </header>
      <div className="tabs" role="tablist">
        {(['matches', 'leaderboard'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`tab ${tab === t ? 'is-active' : ''}`}
            data-testid={`tab-${t}`}
            onClick={() => {
              setTab(t);
              setOpenId(null);
            }}
          >
            <Icon name={t === 'matches' ? 'scroll' : 'trophy'} size={20} />{' '}
            {t === 'matches' ? 'Matches' : 'Leaderboard'}
          </button>
        ))}
      </div>

      {tab === 'matches' && openId === null && (
        <section aria-label="Completed matches">
          {matchesError !== null && (
            <p className="form-error" role="alert" data-testid="history-error">
              {matchesError}
            </p>
          )}
          {matches === null && matchesError === null && <p className="muted">Loading matches…</p>}
          {matches?.length === 0 && (
            <p className="muted" data-testid="history-empty">
              No completed matches yet. Go duel!
            </p>
          )}
          <ul className="history-list">
            {matches?.map((m) => (
              <MatchRow
                key={m.matchId}
                m={m}
                mySlot={mySlot}
                onOpen={() => {
                  setOpenId(m.matchId);
                }}
              />
            ))}
          </ul>
          {matches && matches.length > 0 && !exhausted && (
            <GameButton
              variant="secondary"
              block
              disabled={loadingMore}
              data-testid="history-more"
              onClick={() => {
                void loadMore();
              }}
            >
              {loadingMore ? 'Loading…' : 'Load older matches'}
            </GameButton>
          )}
        </section>
      )}
      {tab === 'matches' && openId !== null && (
        <MatchDetailView
          id={openId}
          onBack={() => {
            setOpenId(null);
          }}
        />
      )}
      {tab === 'leaderboard' && (
        <section aria-label="Leaderboard">
          {boardError !== null && (
            <p className="form-error" role="alert" data-testid="leaderboard-error">
              {boardError}
            </p>
          )}
          {board === null && boardError === null && <p className="muted">Loading leaderboard…</p>}
          {board && <Leaderboard data={board} />}
        </section>
      )}
    </main>
  );
}
