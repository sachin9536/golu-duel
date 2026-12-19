import type { ArenaId, CombatEvent, PlayerIndex } from '@golu/combat-engine';
import { CHARACTER_DISPLAY } from './content/catalog.js';
import { PHRASES, type DialogueTriggerId, type PhraseConfig } from './content/phrases.js';

export interface DialogueLine {
  /** Engine player index (slot - 1) who speaks. */
  player: PlayerIndex;
  phraseId: string;
  text: string;
  triggerEvent: DialogueTriggerId;
  animationId: string | null;
  audioAssetId: string | null;
}

const CHARACTER_ULTIMATES: ReadonlySet<string> = new Set(
  Object.values(CHARACTER_DISPLAY).map((c) => c.ultimateId),
);

/** A player at or under this health after the round who deals at least COMEBACK_DAMAGE comes back. */
export const COMEBACK_HEALTH_BELOW = 30;
export const COMEBACK_DAMAGE = 20;

/** Final health of a player this round according to the events, or null if the events never say. */
function finalHealth(events: readonly CombatEvent[], player: PlayerIndex): number | null {
  let health: number | null = null;
  for (const e of events) {
    if (e.type === 'DAMAGE_DEALT' && e.target === player) health = e.healthAfter;
    else if (e.type === 'BURN_TICK' && e.player === player) health = e.healthAfter;
    else if (e.type === 'HEALED' && e.player === player) health = e.healthAfter;
  }
  return health;
}

function comebackPlayers(events: readonly CombatEvent[]): PlayerIndex[] {
  const dealt: [number, number] = [0, 0];
  for (const e of events) {
    if (e.type === 'DAMAGE_DEALT') dealt[e.attacker] += e.healthDamage;
  }
  const out: PlayerIndex[] = [];
  for (const p of [0, 1] as const) {
    const hp = finalHealth(events, p);
    if (dealt[p] >= COMEBACK_DAMAGE && hp !== null && hp > 0 && hp < COMEBACK_HEALTH_BELOW) {
      out.push(p);
    }
  }
  return out;
}

/** Maps resolved combat events to dialogue triggers per player. */
export function deriveTriggers(
  events: readonly CombatEvent[],
): Array<{ player: PlayerIndex; trigger: DialogueTriggerId }> {
  const out: Array<{ player: PlayerIndex; trigger: DialogueTriggerId }> = [];
  for (const e of events) {
    switch (e.type) {
      case 'COUNTERSPELL_SUCCESS':
        out.push({ player: e.player, trigger: 'COUNTERSPELL_SUCCESS' });
        break;
      case 'ACTION_REVEALED':
        if (e.actionId === 'banka_yadav')
          out.push({ player: e.player, trigger: 'BANKA_YADAV_CAST' });
        if (e.actionId === 'dodge') out.push({ player: e.player, trigger: 'DODGE_USED' });
        // The server's timer auto-lock: the player who ran out of time speaks.
        if (e.actionId === 'hesitate') out.push({ player: e.player, trigger: 'TURN_TIMEOUT' });
        if (CHARACTER_ULTIMATES.has(e.actionId))
          out.push({ player: e.player, trigger: 'CHARACTER_ULTIMATE_CAST' });
        break;
      case 'PREDICTION_RESOLVED':
        out.push({
          player: e.player,
          trigger: e.correct ? 'PREDICTION_CORRECT' : 'PREDICTION_WRONG',
        });
        break;
      case 'DECOY_TRIGGERED':
        out.push({ player: e.player, trigger: 'DECOY_TRIGGERED' });
        break;
      case 'FAKE_ULTIMATE_REVEALED':
        if (e.punished) out.push({ player: e.player, trigger: 'FAKE_ULTIMATE_PUNISH' });
        break;
      case 'SPELL_REFLECTED':
        out.push({ player: e.player, trigger: 'SPELL_REFLECTED' });
        break;
      case 'ROUND_EVENT':
        // One announcer, alternating by round so neither player is favoured.
        out.push({ player: e.round % 2 === 0 ? 0 : 1, trigger: 'ROUND_EVENT_ANNOUNCED' });
        break;
      case 'ATTACK_DODGED':
        out.push({ player: e.attacker, trigger: 'ATTACK_WAS_DODGED' });
        break;
      case 'SHIELD_GAINED':
        if (e.source === 'lallu_defence') {
          out.push({ player: e.player, trigger: 'LALLU_SHIELD_RAISED' });
          out.push({ player: e.player === 0 ? 1 : 0, trigger: 'OPPONENT_LALLU_SHIELD' });
        }
        break;
      case 'BILLI_SUMMONED':
        out.push({ player: e.player, trigger: 'BILLI_SUMMON_RESOLVED' });
        break;
      case 'MANA_STOLEN':
        out.push({ player: e.thief, trigger: 'KHUSHI_MANA_STOLEN' });
        break;
      case 'HAZARD_WARNING':
        // One announcer, alternating by the hazard round so neither player is favoured.
        out.push({ player: e.onRound % 2 === 0 ? 0 : 1, trigger: 'HAZARD_WARNING' });
        break;
      case 'HAZARD_TRIGGERED':
        out.push({ player: e.round % 2 === 0 ? 0 : 1, trigger: 'HAZARD_TRIGGERED' });
        break;
      case 'COMBO_TRIGGERED':
        out.push({ player: e.attacker, trigger: 'COMBO_TRIGGERED' });
        break;
      case 'SUDDEN_DEATH':
        out.push({ player: e.round % 2 === 0 ? 0 : 1, trigger: 'SUDDEN_DEATH' });
        break;
      case 'MATCH_ENDED':
        if (e.outcome.kind === 'win') {
          out.push({ player: e.outcome.winner, trigger: 'MATCH_WON' });
          out.push({ player: e.outcome.winner === 0 ? 1 : 0, trigger: 'MATCH_LOST' });
        }
        break;
      default:
        break;
    }
  }
  for (const player of comebackPlayers(events)) out.push({ player, trigger: 'COMEBACK' });
  return out;
}

/**
 * Deterministic automatic dialogue: at most one line per player per round, chosen by the highest
 * phrase priority (ties broken by catalogue order). COMBAT_RULES §11.
 */
export function selectAutoDialogue(
  events: readonly CombatEvent[],
  catalogue: readonly PhraseConfig[] = PHRASES,
): DialogueLine[] {
  const lines: DialogueLine[] = [];
  for (const player of [0, 1] as const) {
    const triggers = new Set(
      deriveTriggers(events)
        .filter((t) => t.player === player)
        .map((t) => t.trigger),
    );
    let best: PhraseConfig | null = null;
    for (const phrase of catalogue) {
      if (!phrase.enabled || phrase.triggerEvent === null || !triggers.has(phrase.triggerEvent))
        continue;
      if (best === null || phrase.priority > best.priority) best = phrase;
    }
    if (best?.triggerEvent) {
      lines.push({
        player,
        phraseId: best.id,
        text: best.text,
        triggerEvent: best.triggerEvent,
        animationId: best.animationId,
        audioAssetId: best.audioAssetId,
      });
    }
  }
  return lines;
}

/**
 * The arena intro line, shown once when a match starts (there is no combat event for it).
 * `player` is the speaker (engine index); the arena only decides that the line exists.
 */
export function arenaIntroDialogue(
  _arenaId: ArenaId,
  player: PlayerIndex = 0,
  catalogue: readonly PhraseConfig[] = PHRASES,
): DialogueLine | null {
  const phrase = catalogue.find((p) => p.enabled && p.triggerEvent === 'ARENA_INTRO');
  if (!phrase?.triggerEvent) return null;
  return {
    player,
    phraseId: phrase.id,
    text: phrase.text,
    triggerEvent: phrase.triggerEvent,
    animationId: phrase.animationId,
    audioAssetId: phrase.audioAssetId,
  };
}
