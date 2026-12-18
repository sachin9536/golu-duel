import { useState } from 'react';
import { CAT_SKIN_DISPLAY, CHARACTER_DISPLAY, type MatchPlayerView } from '@golu/shared';
import { LIMITS } from '@golu/combat-engine';
import { Avatar } from '../common/Avatar';
import { Bar, useCountTo } from '../common/Bar';
import { CharacterArt } from '../common/CharacterArt';
import { StatusChips } from '../common/StatusChips';
import { PassiveBadge, PredictionBadge } from './HudInfo';
import { cssVars } from './cssVars';

function ManaGems({
  value,
  slot,
  reducedMotion,
}: {
  value: number;
  slot: number;
  reducedMotion: boolean;
}) {
  const shown = useCountTo(value, reducedMotion);
  return (
    <div className="bt-mana" role="img" aria-label={`Mana ${value} of ${LIMITS.maxMana}`}>
      <span className="bt-mana__gems" aria-hidden="true">
        {Array.from({ length: LIMITS.maxMana }, (_, i) => (
          <span key={i} className={`bt-mana__gem${i < value ? ' is-full' : ''}`} />
        ))}
      </span>
      <span className="bt-mana__num">
        <span data-testid={`mana-${slot}`}>{shown}</span>
        <span className="bt-mana__max">/{LIMITS.maxMana}</span>
      </span>
    </div>
  );
}

/**
 * One fighter's HUD block. `player` is the live view (lock state, presence); `shown` is the view
 * whose combat numbers are on screen (held back while the arena plays a resolution).
 */
export function PlayerPanel({
  player,
  shown,
  isYou,
  reducedMotion = false,
  round = 1,
}: {
  player: MatchPlayerView;
  shown?: MatchPlayerView;
  isYou: boolean;
  reducedMotion?: boolean;
  round?: number;
}) {
  const c = (shown ?? player).combat;
  const hp = c?.health ?? 0;
  const [prevHp, setPrevHp] = useState(hp);
  const [hurt, setHurt] = useState(0);
  if (hp !== prevHp) {
    setPrevHp(hp);
    if (hp < prevHp) setHurt((n) => n + 1);
  }
  const char = player.characterId ? CHARACTER_DISPLAY[player.characterId] : null;
  const accent = char?.color ?? '#8f5bff';
  return (
    <section
      className={`bt-fighter ${isYou ? 'bt-fighter--you' : 'bt-fighter--opp'}`}
      data-testid={`player-panel-${player.slot}`}
      aria-label={`${player.displayName}${isYou ? ' (you)' : ''}`}
      style={cssVars({ '--accent': accent })}
    >
      <div className="bt-fighter__medal">
        <div className={`bt-fighter__portrait${hurt > 0 ? ' is-hurt' : ''}`} key={hurt}>
          {player.characterId ? (
            <CharacterArt id={player.characterId} size={64} facing={isYou ? 'right' : 'left'} />
          ) : (
            <Avatar id={player.avatarId} size={40} />
          )}
        </div>
        <span
          className={`bt-fighter__dot ${player.online ? 'is-on' : 'is-off'}`}
          role="img"
          aria-label={player.online ? 'Online' : 'Offline'}
        />
        {c && (
          <span className="bt-fighter__shield">
            <svg viewBox="0 0 24 28" aria-hidden="true">
              <path d="M12 1 L22 5 V14 Q22 23 12 27 Q2 23 2 14 V5 Z" />
            </svg>
            <strong data-testid={`shield-${player.slot}`} className="bt-fighter__shield-n">
              {c.shield}
            </strong>
            <span className="sr-only"> shield</span>
          </span>
        )}
      </div>
      <div className="bt-fighter__body">
        <div className="bt-fighter__id">
          <strong className="bt-fighter__name" data-testid={`player-name-${player.slot}`}>
            {player.displayName}
          </strong>
          <span
            className={`bt-fighter__lock${player.locked ? ' is-locked' : ''}`}
            data-testid={`lock-state-${player.slot}`}
            data-locked={player.locked}
          >
            {player.locked ? 'Locked in' : 'Choosing…'}
          </span>
        </div>
        <div className="bt-fighter__sub">
          {isYou && <span className="bt-fighter__you">YOU</span>}
          <span className="bt-fighter__char">
            {char ? `${char.glyph} ${char.name}` : 'No character'}
          </span>
        </div>
        {c && (
          <>
            <Bar
              label="HP"
              value={c.health}
              max={LIMITS.maxHealth}
              kind="hp"
              testId={`hp-${player.slot}`}
              reducedMotion={reducedMotion}
            />
            <ManaGems value={c.mana} slot={player.slot} reducedMotion={reducedMotion} />
            <Bar
              label="Ultimate"
              value={c.ultimateCharge}
              max={LIMITS.maxUltimateCharge}
              kind="charge"
              testId={`charge-${player.slot}`}
              reducedMotion={reducedMotion}
              readyText="ULTIMATE READY"
            />
            <div className="bt-fighter__extras">
              <PassiveBadge player={player} combat={c} round={round} />
              <PredictionBadge combat={c} round={round} slot={player.slot} />
              <StatusChips statuses={c.statuses} slot={player.slot} />
              {c.billiCompanion && (
                <span
                  className="billi-tag"
                  data-testid={`billi-${player.slot}`}
                  data-skin={player.catSkin}
                  style={cssVars({ '--skin': CAT_SKIN_DISPLAY[player.catSkin].color })}
                >
                  <span aria-hidden="true">🐱</span> Billi{c.billiGuard ? ' on guard' : ''}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
