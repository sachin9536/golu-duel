/**
 * Maps rules 2.0.0 combat events to sound ids so every new event type has a cue. Pure: the
 * game client plays the returned ids when a resolution arrives.
 */
import type { ActionId, CombatEvent, RoundEventId } from '@golu/combat-engine';
import type { SfxId } from './sfx';

export const ROUND_EVENT_SFX: Readonly<Record<RoundEventId, SfxId>> = {
  mana_storm: 'event_mana_storm',
  healing_spring: 'event_healing_spring',
  magical_eclipse: 'event_magical_eclipse',
  elemental_surge: 'event_elemental_surge',
  chaos_round: 'event_chaos_round',
};

/** Character ultimates; banka_yadav keeps its long cinematic sound. */
export const ULTIMATE_SFX: Readonly<Partial<Record<ActionId, SfxId>>> = {
  banka_yadav: 'banka',
  inferno: 'ult_inferno',
  absolute_zero: 'ult_absolute_zero',
  thunder_god: 'ult_thunder_god',
  deaths_embrace: 'ult_deaths_embrace',
  titans_bulwark: 'ult_titans_bulwark',
  shadow_feint: 'ult_shadow_feint',
};

/** Sound for one event, or null when the event is silent (or already covered by the arena plan). */
export function sfxForEvent(event: CombatEvent): SfxId | null {
  switch (event.type) {
    case 'PREDICTION_RESOLVED':
      return event.correct ? 'prediction_correct' : 'prediction_wrong';
    case 'DECOY_TRIGGERED':
      return 'decoy_puff';
    case 'FAKE_ULTIMATE_REVEALED':
      return 'fake_ultimate_fizzle';
    case 'SPELL_REFLECTED':
      return 'spell_reflect';
    case 'PASSIVE_TRIGGERED':
      return 'passive_proc';
    case 'ROUND_EVENT':
      return ROUND_EVENT_SFX[event.event.id];
    case 'ACTION_REVEALED':
      return event.actionId === 'hesitate' ? null : (ULTIMATE_SFX[event.actionId] ?? null);
    default:
      return null;
  }
}

const PLAN_COVERED: ReadonlySet<CombatEvent['type']> = new Set([
  'PREDICTION_RESOLVED',
  'DECOY_TRIGGERED',
  'FAKE_ULTIMATE_REVEALED',
  'SPELL_REFLECTED',
  'PASSIVE_TRIGGERED',
]);

/** Event types handled here (not by the arena plan), to avoid double-playing banka/impacts. */
export function eventCues(
  events: readonly CombatEvent[],
  stepMs = 350,
): Array<{ sfx: SfxId; delayMs: number }> {
  const out: Array<{ sfx: SfxId; delayMs: number }> = [];
  let delayMs = 0;
  for (const e of events) {
    if (e.type === 'ACTION_REVEALED' && e.actionId === 'banka_yadav') continue; // arena plays it
    if (PLAN_COVERED.has(e.type)) continue; // the arena plan already plays these cues
    const sfx = sfxForEvent(e);
    if (!sfx) continue;
    out.push({ sfx, delayMs });
    delayMs += stepMs;
  }
  return out.slice(0, 8);
}
