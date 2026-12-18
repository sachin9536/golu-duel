import { ACTIONS, LIMITS, PREDICTION } from './config.js';
import { ROUND_EVENT_CONFIG } from './arenas.js';
import { hasStatus } from './helpers.js';
import type {
  ActionAvailability,
  ActionCategory,
  ActionId,
  ActionRejectionReason,
  ActionValidation,
  MatchState,
  PlayerIndex,
  SubmittedAction,
} from './types.js';
import { ACTION_CATEGORIES, ACTION_IDS } from './types.js';

function isActionId(value: unknown): value is ActionId {
  return typeof value === 'string' && (ACTION_IDS as readonly string[]).includes(value);
}

function isCategory(value: unknown): value is ActionCategory {
  return typeof value === 'string' && (ACTION_CATEGORIES as readonly string[]).includes(value);
}

export function getActionCategory(actionId: ActionId): ActionCategory {
  return ACTIONS[actionId].category;
}

/** Effective mana cost this round: Chaos Round reduces non-zero costs by 1 (minimum 1). */
export function getEffectiveManaCost(
  state: Pick<MatchState, 'roundEvent'>,
  actionId: ActionId,
): number {
  const cost = ACTIONS[actionId].manaCost;
  if (cost > 0 && state.roundEvent?.id === 'chaos_round') {
    return Math.max(
      ROUND_EVENT_CONFIG.chaosMinimumCost,
      cost - ROUND_EVENT_CONFIG.chaosCostReduction,
    );
  }
  return cost;
}

function rejection(
  state: MatchState,
  player: PlayerIndex,
  actionId: ActionId,
  predicting: boolean,
): ActionRejectionReason | null {
  if (state.phase !== 'planning') return 'match_finished';
  const p = state.players[player];
  const cfg = ACTIONS[actionId];
  if (cfg.signatureOf !== null && cfg.signatureOf !== p.characterId) return 'not_your_signature';
  const readyOn = p.cooldowns[actionId];
  if (readyOn !== undefined && readyOn > state.round) return 'on_cooldown';
  if ((cfg.requiresCharge || cfg.chargeCost > 0) && p.ultimateCharge < LIMITS.maxUltimateCharge) {
    return 'insufficient_charge';
  }
  if (predicting && p.predictionReadyOnRound > state.round) return 'prediction_unavailable';
  const surcharge = predicting ? PREDICTION.surcharge : 0;
  if (p.mana < getEffectiveManaCost(state, actionId) + surcharge) return 'insufficient_mana';
  if (actionId === 'dodge' && hasStatus(p, 'frozen')) return 'frozen_cannot_dodge';
  return null;
}

export function validateAction(
  state: MatchState,
  player: PlayerIndex,
  action: SubmittedAction,
): ActionValidation {
  if (!isActionId(action.actionId)) return { ok: false, reason: 'unknown_action' };
  const prediction = action.prediction ?? null;
  if (prediction !== null && !isCategory(prediction)) {
    return { ok: false, reason: 'prediction_unavailable' };
  }
  const reason = rejection(state, player, action.actionId, prediction !== null);
  return reason === null ? { ok: true } : { ok: false, reason };
}

export function getActionAvailability(
  state: MatchState,
  player: PlayerIndex,
): ActionAvailability[] {
  const p = state.players[player];
  return ACTION_IDS.map((actionId) => {
    const cfg = ACTIONS[actionId];
    const reason = rejection(state, player, actionId, false);
    const readyOn = p.cooldowns[actionId];
    return {
      actionId,
      category: cfg.category,
      available: reason === null,
      reason,
      manaCost: getEffectiveManaCost(state, actionId),
      chargeCost: cfg.chargeCost,
      readyOnRound: readyOn !== undefined && readyOn > state.round ? readyOn : null,
    };
  });
}
