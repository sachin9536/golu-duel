/** Banner queue items: one banner shows at a time, each for a short hold. */
import type { CombatEvent } from '@golu/combat-engine';
import { COMBO_DISPLAY, HAZARD_DISPLAY, SUDDEN_DEATH_DISPLAY } from '@golu/shared';

export type BannerKind = 'event' | 'hazard' | 'combo' | 'sudden' | 'info';

export interface Banner {
  id: number;
  /** Dedupe key: a banner with a key already in the queue is dropped. */
  key: string;
  kind: BannerKind;
  glyph: string;
  text: string;
  color: string;
  /** How long it stays up, in ms. */
  ms: number;
}

export const BANNER_MS = 1500;
export const BANNER_MS_LONG = 2200;
export const MAX_BANNERS = 4;

/** Banners worth interrupting the watcher for, from one round's events (rules 2.1). */
export function bannersFromEvents(
  matchId: string,
  round: number,
  events: readonly CombatEvent[],
): Omit<Banner, 'id'>[] {
  const out: Omit<Banner, 'id'>[] = [];
  for (const e of events) {
    switch (e.type) {
      case 'HAZARD_TRIGGERED': {
        const h = HAZARD_DISPLAY[e.hazardId];
        out.push({
          key: `h:${matchId}:${round}`,
          kind: 'hazard',
          glyph: h.glyph,
          text: h.name.toUpperCase(),
          color: h.color,
          ms: BANNER_MS,
        });
        break;
      }
      case 'COMBO_TRIGGERED': {
        const c = COMBO_DISPLAY[e.combo];
        out.push({
          key: `c:${matchId}:${round}:${e.combo}:${e.attacker}`,
          kind: 'combo',
          glyph: c.glyph,
          text: `${c.name.toUpperCase()} +${e.bonus}`,
          color: c.color,
          ms: BANNER_MS,
        });
        break;
      }
      case 'SUDDEN_DEATH':
        out.push({
          key: `s:${matchId}:${e.round}`,
          kind: 'sudden',
          glyph: SUDDEN_DEATH_DISPLAY.glyph,
          text: SUDDEN_DEATH_DISPLAY.name.toUpperCase(),
          color: SUDDEN_DEATH_DISPLAY.color,
          ms: BANNER_MS_LONG,
        });
        break;
      default:
        break;
    }
  }
  return out;
}
