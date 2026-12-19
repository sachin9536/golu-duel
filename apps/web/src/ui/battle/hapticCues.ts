import { ACTIONS, type CombatEvent } from '@golu/combat-engine';
import { BIG_HIT_DAMAGE, type HapticKind } from '../../lib/haptics';

/**
 * Which vibration (if any) a resolved round deserves for the viewer, strongest first:
 * sudden death, a knockout, an ultimate, then a big hit on you. `me` is your player index (0 or 1).
 */
export function hapticForEvents(events: readonly CombatEvent[], me: 0 | 1): HapticKind | null {
  let ko = false;
  let ultimate = false;
  let bigHit = false;
  for (const e of events) {
    switch (e.type) {
      case 'SUDDEN_DEATH':
        return 'suddenDeath';
      case 'MATCH_ENDED':
        ko = true;
        break;
      case 'DAMAGE_DEALT':
        if (e.healthAfter <= 0) ko = true;
        if (e.target === me && e.healthDamage >= BIG_HIT_DAMAGE) bigHit = true;
        break;
      case 'ACTION_REVEALED':
        if (e.actionId !== 'hesitate' && ACTIONS[e.actionId].group === 'ultimate') ultimate = true;
        break;
      default:
        break;
    }
  }
  if (ko) return 'ko';
  if (ultimate) return 'ultimate';
  if (bigHit) return 'bigHit';
  return null;
}
