/**
 * Pure helpers for the round reveal: the "move VS move" clash banner shown before the arena plays
 * a resolution, and the comic pop-up badges for the big moments inside it. Everything is read from
 * the authoritative events; nothing here decides an outcome.
 */
import type { CombatEvent, PlayerIndex } from '@golu/combat-engine';
import { ACTION_DISPLAY, HESITATE_DISPLAY, type Slot } from '@golu/shared';
import { CLASH_TEXT, POP_PHRASES } from './popContent';

/** How long the clash banner holds before the resolution plays. */
export const CLASH_MS = 1100;
/** Calm mode / reduced motion: a plain fade, a bit shorter. */
export const CLASH_MS_REDUCED = 700;

export const clashDuration = (reducedMotion: boolean): number =>
  reducedMotion ? CLASH_MS_REDUCED : CLASH_MS;

export interface ClashSide {
  slot: Slot;
  label: string;
  glyph: string;
  color: string;
  hesitated: boolean;
}

export interface ClashInfo {
  /** Slot 1's move first, slot 2's second (P1 VS P2). */
  sides: [ClashSide, ClashSide];
}

function side(
  player: PlayerIndex,
  e: Extract<CombatEvent, { type: 'ACTION_REVEALED' }>,
): ClashSide {
  const slot: Slot = player === 0 ? 1 : 2;
  if (e.actionId === 'hesitate') {
    return {
      slot,
      label: CLASH_TEXT.hesitate,
      glyph: HESITATE_DISPLAY.glyph,
      color: HESITATE_DISPLAY.color,
      hesitated: true,
    };
  }
  const d = ACTION_DISPLAY[e.actionId];
  return { slot, label: d.name.toUpperCase(), glyph: d.glyph, color: d.color, hesitated: false };
}

/** The two revealed moves of a round, or null when the events carry fewer than two reveals. */
export function clashFromEvents(events: readonly CombatEvent[]): ClashInfo | null {
  const found: (ClashSide | undefined)[] = [undefined, undefined];
  for (const e of events) {
    if (e.type === 'ACTION_REVEALED') found[e.player] = side(e.player, e);
  }
  const [a, b] = found;
  return a && b ? { sides: [a, b] } : null;
}

/** Screen-reader sentence for the clash banner. */
export function clashAria(info: ClashInfo, names: readonly [string, string]): string {
  const [a, b] = info.sides;
  return `${names[0]} plays ${a.label.toLowerCase()} versus ${names[1]} plays ${b.label.toLowerCase()}`;
}

export type PopKind = 'counter' | 'reflect' | 'dodge' | 'steal' | 'read';

export interface Pop {
  key: string;
  kind: PopKind;
  glyph: string;
  text: string;
  /** Slot of the player who earned it (their name is shown under the text). */
  slot: Slot;
  color: string;
}

const slotOf = (p: PlayerIndex): Slot => (p === 0 ? 1 : 2);
const MAX_POPS = 4;

/** Comic badges for one resolution, in event order (read first: it is the reveal's headline). */
export function popsFromEvents(round: number, events: readonly CombatEvent[]): Pop[] {
  const reads: Pop[] = [];
  const rest: Pop[] = [];
  events.forEach((e, i) => {
    const key = `${round}:${i}`;
    switch (e.type) {
      case 'PREDICTION_RESOLVED':
        if (e.correct)
          reads.push({
            key,
            kind: 'read',
            glyph: '📖',
            text: POP_PHRASES.readLikeABook,
            slot: slotOf(e.player),
            color: '#ffd24a',
          });
        break;
      case 'COUNTERSPELL_SUCCESS':
        rest.push({
          key,
          kind: 'counter',
          glyph: '🌀',
          text: POP_PHRASES.counterspell,
          slot: slotOf(e.player),
          color: '#b58cff',
        });
        break;
      case 'SPELL_REFLECTED':
        rest.push({
          key,
          kind: 'reflect',
          glyph: '🪞',
          text: POP_PHRASES.reflect,
          slot: slotOf(e.player),
          color: '#7fe3ff',
        });
        break;
      case 'ATTACK_DODGED':
        rest.push({
          key,
          kind: 'dodge',
          glyph: '💨',
          text: POP_PHRASES.dodge,
          slot: slotOf(e.defender),
          color: '#7dffb0',
        });
        break;
      case 'MANA_STOLEN':
        rest.push({
          key,
          kind: 'steal',
          glyph: '💰',
          text: POP_PHRASES.manaSteal,
          slot: slotOf(e.thief),
          color: '#ffc93c',
        });
        break;
      default:
        break;
    }
  });
  return [...reads, ...rest].slice(0, MAX_POPS);
}
