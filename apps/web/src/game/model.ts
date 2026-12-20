import type { ArenaId, CharacterId, HazardId, RoundEvent, StatusId } from '@golu/combat-engine';
import { DEFAULT_CAT_SKIN, isCatSkin, type CatSkin, type MatchView } from '@golu/shared';
import type { Side } from './choreography';

export interface ArenaSideModel {
  characterId: CharacterId;
  hasShield: boolean;
  golden: boolean;
  billi: boolean;
  defeated: boolean;
  /** Winner of a finished match (victory pose). */
  victor: boolean;
  /** Overdrive is active this round (rules 2.2.0): fiery aura. */
  overdrive: boolean;
  health: number;
  /** This player has locked an action in for the round. */
  locked: boolean;
  statuses: StatusId[];
  catSkin: CatSkin;
}

export interface ArenaModel {
  left: ArenaSideModel;
  right: ArenaSideModel;
  round: number;
  phase: MatchView['phase'];
  arenaId: ArenaId | null;
  roundEvent: RoundEvent | null;
  /** Hazard announced for the NEXT round (rules 2.1.0); drives the omen ambience. */
  hazardWarning: HazardId | null;
}

/** Maps an authoritative MatchView onto the two arena sides (viewer on the left). */
export function modelFromView(view: MatchView): ArenaModel | null {
  const me = view.players[view.yourSlot - 1];
  const opp = view.players[view.yourSlot === 1 ? 1 : 0];
  if (!me?.characterId || !opp?.characterId) return null;
  const outcome = view.phase === 'finished' ? view.outcome : null;
  const sideModel = (p: typeof me, slot: 1 | 2): ArenaSideModel | null => {
    if (!p.characterId) return null;
    const c = p.combat;
    return {
      characterId: p.characterId,
      hasShield: c !== null && c.shield > 0,
      golden:
        c !== null &&
        c.shields.some((s) => s.source === 'lallu_defence' || s.source === 'royal_decree'),
      billi: c?.billiCompanion ?? false,
      defeated:
        outcome !== null &&
        (outcome.kind === 'draw' || (outcome.kind === 'win' && outcome.winnerSlot !== slot)),
      victor: outcome !== null && outcome.kind === 'win' && outcome.winnerSlot === slot,
      overdrive: c?.overdrive === true,
      health: c?.health ?? 100,
      locked: p.locked,
      catSkin: isCatSkin(p.catSkin) ? p.catSkin : DEFAULT_CAT_SKIN,
      statuses: c ? [...new Set(c.statuses.map((s) => s.id))] : [],
    };
  };
  const left = sideModel(me, view.yourSlot);
  const right = sideModel(opp, view.yourSlot === 1 ? 2 : 1);
  // Older fixtures / pre-2.0.0 views may lack these fields: render neutral.
  const v2 = view as Partial<Pick<MatchView, 'arena' | 'roundEvent' | 'hazardWarning'>>;
  return left && right
    ? {
        left,
        right,
        round: view.round,
        phase: view.phase,
        arenaId: v2.arena?.id ?? null,
        roundEvent: v2.roundEvent ?? null,
        hazardWarning: v2.hazardWarning?.hazardId ?? null,
      }
    : null;
}

export const SIDES: readonly Side[] = ['left', 'right'];
