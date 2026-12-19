import { Fragment, useState } from 'react';
import type { MatchMode, MatchOptions } from '@golu/combat-engine';
import {
  DEFAULT_MATCH_OPTIONS,
  MATCH_MODE_ORDER,
  MODE_DISPLAY,
  TURN_TIMER_DISPLAY,
  matchOptionsLabel,
} from '@golu/shared';
import { useApp, useClient } from '../app/context';
import { Avatar } from './common/Avatar';
import { CharacterArt } from './common/CharacterArt';
import { GameButton } from './common/GameButton';
import { Icon, type IconName } from './common/Icon';

export function Lobby() {
  const { state, dispatch, api, audio } = useApp();
  const client = useClient();
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<MatchOptions>(DEFAULT_MATCH_OPTIONS);
  const user = state.user;
  const lobby = state.lobby;
  if (!user) return null;

  const me = lobby?.players.find((p) => p.slot === user.slot) ?? null;
  const other = lobby?.players.find((p) => p.slot !== user.slot) ?? null;
  const open = lobby?.openMatch ?? null;
  const joined = open?.joinedSlots.includes(user.slot) ?? false;

  const run = async (fn: () => Promise<unknown>): Promise<void> => {
    audio.unlock();
    setBusy(true);
    await fn();
    setBusy(false);
  };

  const logout = async (): Promise<void> => {
    const r = await api.logout();
    // 401 means the session is already gone. Any other failure leaves the cookie valid, so do not
    // pretend to be signed out (matters on a shared device).
    if (!r.ok && r.status !== 401) {
      dispatch({
        type: 'notice/set',
        kind: 'error',
        text: 'Could not sign out. Check your connection and try again.',
      });
      return;
    }
    client.disconnect();
    dispatch({ type: 'auth/logout' });
  };

  const welcome = state.profile?.displayName ?? user.displayName;
  const plates = [
    { slot: user.slot, who: me, mine: true },
    { slot: user.slot === 1 ? 2 : 1, who: other, mine: false },
  ] as const;

  return (
    <main className="scene lobby" data-testid="lobby-screen">
      <header className="lobby__head">
        <h1 className="lobby__title">The Duel Hall</h1>
        <p className="lobby__welcome">
          Welcome, <strong data-testid="lobby-welcome-name">{welcome}</strong>!
        </p>
      </header>

      <section className="lobby__arena" aria-label="Players">
        {plates.map(({ slot, who, mine }, i) => (
          <Fragment key={slot}>
            {i === 1 && (
              <div className="vs-emblem" aria-hidden="true">
                <span>VS</span>
              </div>
            )}
            <div
              className={`nameplate nameplate--${mine ? 'me' : 'them'}${who ? '' : ' is-empty'}`}
              data-testid={`lobby-player-${slot}`}
            >
              <div className="medallion">
                {who ? (
                  <span className="medallion__portrait" aria-hidden="true">
                    <CharacterArt
                      id={slot === 1 ? 'pyromancer' : 'frost_witch'}
                      size={74}
                      variant="portrait"
                      facing={mine ? 'right' : 'left'}
                    />
                  </span>
                ) : (
                  <Avatar id={undefined} size={64} />
                )}
                <span
                  className={`gem ${who?.online ? 'gem--on' : 'gem--off'}`}
                  data-testid={`online-badge-${slot}`}
                  data-online={who?.online ?? false}
                  role="img"
                  aria-label={who?.online ? 'Online' : 'Offline'}
                />
              </div>
              <span className="ribbon ribbon--small">
                <span className="ribbon__text">
                  {who ? who.displayName : lobby === null ? '…' : 'Waiting'}
                  {mine ? ' (you)' : ''}
                </span>
              </span>
              <span className="nameplate__state">
                {who ? (who.online ? 'Online' : 'Offline') : 'Not here yet'}
              </span>
            </div>
          </Fragment>
        ))}
      </section>
      {lobby === null && <p className="lobby__note">Joining the lobby…</p>}
      {other && !other.online && (
        <p className="notice" data-testid="lobby-opponent-offline">
          {other.displayName} is offline right now. You can open a match; they can join when they
          come online.
        </p>
      )}
      {me && !me.online && <p className="lobby__note">Reconnecting you to the lobby…</p>}

      <section className="lobby__cta" aria-label="Match">
        {open === null && (
          <>
            <p className="lobby__note">No duel is open. Start one and pick your wizard.</p>
            <MatchOptionsPicker value={options} onChange={setOptions} />
            <GameButton
              size="xl"
              shine
              pulse
              sfx="ui_pop"
              data-testid="lobby-create"
              disabled={busy}
              onClick={() => {
                void run(() => client.createMatch(options));
              }}
            >
              <Icon name="swords" size={26} /> Create Duel
            </GameButton>
          </>
        )}
        {open !== null && (
          <>
            <p className="lobby__note" data-testid="lobby-match-status">
              {open.status === 'setup'
                ? joined
                  ? 'Your match is being set up.'
                  : `${other?.displayName ?? 'Your opponent'} opened a match.`
                : 'A match is in progress.'}
            </p>
            <OpenOptions options={open.options} />
            {joined ? (
              <GameButton
                size="xl"
                shine
                pulse
                sfx="ui_pop"
                data-testid="lobby-resume"
                disabled={busy}
                onClick={() => {
                  void run(() => client.resync());
                }}
              >
                <Icon name="swords" size={26} /> Resume Duel
              </GameButton>
            ) : (
              <GameButton
                size="xl"
                shine
                pulse
                sfx="ui_pop"
                variant="success"
                data-testid="lobby-join"
                disabled={busy || open.status !== 'setup'}
                onClick={() => {
                  void run(() => client.joinMatch(open.matchId));
                }}
              >
                <Icon name="swords" size={26} /> Join Duel
              </GameButton>
            )}
          </>
        )}
      </section>

      <nav className="lobby__nav" aria-label="More">
        <RoundNav
          testId="nav-history"
          label="History"
          icon="scroll"
          onClick={() => {
            dispatch({ type: 'nav/set', nav: 'history' });
          }}
        />
        <RoundNav
          testId="nav-leaderboard"
          label="Leaderboard"
          icon="trophy"
          onClick={() => {
            dispatch({ type: 'nav/set', nav: 'leaderboard' });
          }}
        />
        <RoundNav
          testId="nav-settings"
          label="Settings"
          icon="gear"
          onClick={() => {
            dispatch({ type: 'nav/set', nav: 'settings' });
          }}
        />
        <RoundNav
          testId="logout"
          label="Log out"
          icon="door"
          tone="ruby"
          onClick={() => {
            void logout();
          }}
        />
      </nav>
    </main>
  );
}

function RoundNav({
  testId,
  label,
  icon,
  tone = 'violet',
  onClick,
}: {
  testId: string;
  label: string;
  icon: IconName;
  tone?: 'violet' | 'ruby';
  onClick: () => void;
}) {
  return (
    <div className="roundnav">
      <GameButton
        variant={tone === 'ruby' ? 'danger' : 'secondary'}
        className="btn--round"
        aria-label={label}
        data-testid={testId}
        onClick={onClick}
      >
        <Icon name={icon} size={28} />
      </GameButton>
      <span className="roundnav__label" aria-hidden="true">
        {label}
      </span>
    </div>
  );
}

/** Options the creator picks before opening a duel: mode and turn timer. */
export function MatchOptionsPicker({
  value,
  onChange,
}: {
  value: MatchOptions;
  onChange: (next: MatchOptions) => void;
}) {
  const timerKey = value.turnSeconds === null ? 'off' : '30';
  return (
    <div className="mopts" data-testid="match-options">
      <div className="mopts__group">
        <span className="mopts__label" id="mopt-mode">
          Mode
        </span>
        <div className="segmented" role="radiogroup" aria-labelledby="mopt-mode">
          {MATCH_MODE_ORDER.map((m: MatchMode) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={value.mode === m}
              className={`segmented__opt${value.mode === m ? ' is-on' : ''}`}
              data-testid={`opt-mode-${m}`}
              onClick={() => {
                onChange({ ...value, mode: m });
              }}
            >
              {MODE_DISPLAY[m].glyph} {MODE_DISPLAY[m].name}
              <small>{MODE_DISPLAY[m].maxHealth} HP</small>
            </button>
          ))}
        </div>
        <p className="mopts__hint" data-testid="opt-mode-summary">
          {MODE_DISPLAY[value.mode].summary}
        </p>
      </div>
      <div className="mopts__group">
        <span className="mopts__label" id="mopt-timer">
          Turn timer
        </span>
        <div className="segmented" role="radiogroup" aria-labelledby="mopt-timer">
          {(['off', '30'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={timerKey === k}
              className={`segmented__opt${timerKey === k ? ' is-on' : ''}`}
              data-testid={`opt-timer-${k}`}
              onClick={() => {
                onChange({ ...value, turnSeconds: k === 'off' ? null : 30 });
              }}
            >
              {k === 'off' ? 'Off' : '30s'}
            </button>
          ))}
        </div>
        <p className="mopts__hint">{TURN_TIMER_DISPLAY[timerKey].summary}</p>
      </div>
    </div>
  );
}

function OpenOptions({ options }: { options: MatchOptions | undefined }) {
  // Matches created before 2.1 have no options.
  if (options === undefined) return null;
  return (
    <p className="mopts__open" data-testid="lobby-match-options">
      <b>{matchOptionsLabel(options)}</b>
      <span>
        {MODE_DISPLAY[options.mode].summary}{' '}
        {TURN_TIMER_DISPLAY[options.turnSeconds === null ? 'off' : '30'].summary}
      </span>
    </p>
  );
}
