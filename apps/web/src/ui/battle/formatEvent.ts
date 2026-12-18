/** Turns authoritative CombatEvents into readable sentences. Numbers come only from the events. */
import type { ActionId, CombatEvent, DamageModifier, StatusId } from '@golu/combat-engine';
import {
  ACTION_DISPLAY,
  BILLI_OUTCOME_DISPLAY,
  CATEGORY_DISPLAY,
  PASSIVE_DISPLAY,
  ROUND_EVENT_DISPLAY,
  STATUS_DISPLAY,
  roundEventTitle,
} from '@golu/shared';

export type LogTone = 'action' | 'damage' | 'heal' | 'defence' | 'status' | 'info' | 'result';

export interface LogLine {
  text: string;
  tone: LogTone;
  /** Bookkeeping lines (mana, charge, expiry) are hidden unless "details" is on. */
  minor: boolean;
}

export type PlayerNames = readonly [string, string];

const MODIFIER_LABEL: Record<Extract<DamageModifier, { kind: 'flat' }>['source'], string> = {
  soaked_bonus: 'Soaked bonus',
  billi_guard: 'Billi guard',
  arena: 'arena bonus',
  round_event: 'round event',
  rising_flames: 'Rising Flames',
  frozen_focus: 'Frozen Focus',
  charged_energy: 'Charged Energy',
  elusive: 'Elusive Presence',
};

export function formatModifier(m: DamageModifier): string {
  if (m.kind === 'percent') {
    const p = Math.round(m.value * 100);
    return `${p >= 0 ? '+' : '−'}${Math.abs(p)}% Frozen bonus`;
  }
  const abs = Math.abs(m.value);
  if (m.source === 'billi_guard') return `Billi guard −${abs}`;
  return `${m.value >= 0 ? '+' : '−'}${abs} ${MODIFIER_LABEL[m.source]}`;
}

function statusName(id: StatusId): string {
  return STATUS_DISPLAY[id].name;
}

export function formatEvent(e: CombatEvent, names: PlayerNames): LogLine {
  const n = (p: 0 | 1): string => names[p];
  const act = (id: ActionId | 'unbreakable' | 'healing_spring'): string =>
    id === 'unbreakable'
      ? 'Unbreakable'
      : id === 'healing_spring'
        ? 'Healing Spring'
        : ACTION_DISPLAY[id].name;
  switch (e.type) {
    case 'ROUND_RESOLUTION_STARTED':
      return { text: `Round ${e.round} resolves`, tone: 'info', minor: true };
    case 'ACTION_REVEALED':
      return {
        text: `${n(e.player)} used ${act(e.actionId)}${e.prediction !== null ? ` and guessed ${CATEGORY_DISPLAY[e.prediction].name}` : ''}`,
        tone: 'action',
        minor: false,
      };
    case 'MANA_SPENT':
      return {
        text: `${n(e.player)} spent ${e.amount} mana for ${act(e.actionId)}${e.predictionSurcharge > 0 ? ` (incl. ${e.predictionSurcharge} for the guess)` : ''} (${e.manaAfter} left)`,
        tone: 'info',
        minor: true,
      };
    case 'ULTIMATE_SPENT':
      return {
        text: `${n(e.player)} spent ${e.amount} ultimate charge`,
        tone: 'info',
        minor: true,
      };
    case 'SHIELD_GAINED': {
      const capped =
        e.requested > e.amount ? ` (capped from ${e.requested} by the shield limit)` : '';
      return {
        text: `${n(e.player)} gained ${e.amount} shield from ${act(e.source)}${capped}`,
        tone: 'defence',
        minor: false,
      };
    }
    case 'DODGE_PREPARED':
      return { text: `${n(e.player)} prepares to Dodge`, tone: 'defence', minor: true };
    case 'BILLI_SUMMONED':
      return {
        text: `${n(e.player)}: ${BILLI_OUTCOME_DISPLAY[e.outcome]}`,
        tone: 'defence',
        minor: false,
      };
    case 'BILLI_GUARD_SET':
      return {
        text: `Billi will weaken the next attack against ${n(e.player)}`,
        tone: 'defence',
        minor: true,
      };
    case 'COUNTERSPELL_SUCCESS':
      return {
        text: `${n(e.player)}'s Counterspell cancelled ${n(e.cancelledPlayer)}'s ${act(e.cancelledActionId)}`,
        tone: 'defence',
        minor: false,
      };
    case 'COUNTERSPELL_FIZZLED':
      return {
        text: `${n(e.player)}'s Counterspell fizzled — there was nothing to counter`,
        tone: 'info',
        minor: false,
      };
    case 'ATTACK_DODGED':
      return {
        text: `${n(e.defender)} dodged ${n(e.attacker)}'s ${act(e.actionId)}`,
        tone: 'defence',
        minor: false,
      };
    case 'DODGE_WASTED':
      return {
        text: `${n(e.player)}'s Dodge had nothing to avoid`,
        tone: 'info',
        minor: false,
      };
    case 'DAMAGE_DEALT': {
      const mods = e.modifiers.map(formatModifier);
      const breakdown = [`base ${e.baseDamage}`, ...mods].join(', ');
      const parts = [
        `${n(e.attacker)}'s ${act(e.actionId)} hit ${n(e.target)} for ${e.totalDamage} (${breakdown})`,
      ];
      if (e.absorbedByShield > 0) parts.push(`absorbed ${e.absorbedByShield} by shield`);
      parts.push(`${e.healthDamage} damage to health`);
      return { text: parts.join(' — '), tone: 'damage', minor: false };
    }
    case 'BILLI_GUARD_CONSUMED':
      return {
        text: `Billi guard −${e.reducedBy} on the attack against ${n(e.player)}`,
        tone: 'defence',
        minor: false,
      };
    case 'HEALED': {
      const curse = e.reducedByCurse ? ` (halved by Cursed, from ${e.requested})` : '';
      return {
        text: `${n(e.player)} healed ${e.amount} from ${act(e.source)}${curse}`,
        tone: 'heal',
        minor: false,
      };
    }
    case 'MANA_STOLEN':
      return {
        text: `${n(e.thief)} stole ${e.gained} mana from ${n(e.victim)}`,
        tone: 'action',
        minor: false,
      };
    case 'MANA_REFUNDED':
      return {
        text: `${n(e.player)} was refunded ${e.amount} mana for a successful Dodge`,
        tone: 'heal',
        minor: false,
      };
    case 'STATUS_APPLIED':
      return {
        text: `${n(e.player)} is ${e.refreshed ? 'still' : 'now'} ${statusName(e.status)}${e.refreshed ? ' (refreshed)' : ''}`,
        tone: 'status',
        minor: false,
      };
    case 'STATUS_REMOVED':
      return {
        text: `${n(e.player)} is no longer ${statusName(e.status)} (${e.reason})`,
        tone: 'status',
        minor: e.reason === 'expired',
      };
    case 'BURN_TICK': {
      const abs = e.absorbedByShield > 0 ? `, absorbed ${e.absorbedByShield} by shield` : '';
      return {
        text: `Burning hurt ${n(e.player)} for ${e.damage}${abs} — ${e.healthDamage} damage to health`,
        tone: 'damage',
        minor: false,
      };
    }
    case 'SHIELD_EXPIRED':
      return {
        text: `${n(e.player)}'s ${act(e.source)} shield faded (${e.amount} left)`,
        tone: 'info',
        minor: true,
      };
    case 'ULTIMATE_CHARGED':
      return {
        text: `${n(e.player)} gained ${e.amount} ultimate charge (${e.chargeAfter}/100)`,
        tone: 'info',
        minor: true,
      };
    case 'ULTIMATE_READY':
      return {
        text: `${n(e.player)}'s ultimate is ready!`,
        tone: 'action',
        minor: false,
      };
    case 'MATCH_ENDED':
      return {
        text:
          e.outcome.kind === 'win'
            ? `${n(e.outcome.winner)} wins the match!`
            : 'The match ends in a draw',
        tone: 'result',
        minor: false,
      };
    case 'ROUND_STARTED':
      return {
        text: `Round ${e.round} begins (mana +${e.manaGained[0]} / +${e.manaGained[1]})`,
        tone: 'info',
        minor: true,
      };
    case 'ROUND_EVENT':
      return {
        text: `Round ${e.round} event: ${roundEventTitle(e.event)} — ${ROUND_EVENT_DISPLAY[e.event.id].description}`,
        tone: 'info',
        minor: false,
      };
    case 'EVENT_EFFECT':
      return {
        text:
          e.kind === 'mana'
            ? `${ROUND_EVENT_DISPLAY[e.event].name}: ${n(e.player)} gained ${e.amount} mana`
            : `${ROUND_EVENT_DISPLAY[e.event].name}: ${n(e.player)} healed ${e.amount}`,
        tone: e.kind === 'heal' ? 'heal' : 'info',
        minor: false,
      };
    case 'PREDICTION_RESOLVED': {
      const guessed = CATEGORY_DISPLAY[e.predicted].name;
      const actual = CATEGORY_DISPLAY[e.actual].name;
      if (e.correct) {
        return {
          text: `${n(e.player)} guessed ${guessed} — correct! +${e.manaGained} mana, +${e.chargeGained} charge`,
          tone: 'action',
          minor: false,
        };
      }
      return {
        text: e.foiledByDecoy
          ? `${n(e.player)}'s guess (${guessed}) was foiled by a Decoy Spell — guessing is off until round ${e.readyOnRound}`
          : `${n(e.player)} guessed ${guessed} but it was ${actual} — guessing is off until round ${e.readyOnRound}`,
        tone: 'info',
        minor: false,
      };
    }
    case 'DECOY_TRIGGERED':
      return {
        text: `${n(e.player)}'s Decoy Spell foiled ${n(e.foiledPlayer)}'s guess`,
        tone: 'defence',
        minor: false,
      };
    case 'FAKE_ULTIMATE_REVEALED':
      return {
        text: e.punished
          ? `${n(e.player)}'s Fake Ultimate was a bluff and it worked: drained ${e.manaDrained} mana, gained ${e.manaGained}`
          : `${n(e.player)}'s Fake Ultimate was a bluff — nobody fell for it`,
        tone: 'action',
        minor: false,
      };
    case 'SPELL_REFLECTED':
      return {
        text: `${n(e.player)} reflected ${n(e.attacker)}'s ${act(e.reflectedActionId)} for ${e.damage} damage back`,
        tone: 'defence',
        minor: false,
      };
    case 'PASSIVE_TRIGGERED': {
      const name = PASSIVE_DISPLAY[e.passive].name;
      const what: Record<typeof e.effect, string> = {
        stack_gained: `gained a stack (${e.stacks})`,
        stacks_spent: 'spent its stacks',
        stacks_lost: 'lost its stacks',
        bonus_applied: 'boosted the attack',
        emergency_shield: 'raised an emergency shield',
        elusive: 'made them Elusive for next round',
        refund: 'refunded mana',
      };
      return {
        text: `${n(e.player)}'s ${name} ${what[e.effect]}`,
        tone: 'info',
        minor: e.effect === 'bonus_applied',
      };
    }
  }
}
