/**
 * Simultaneous round resolver. Implements docs/COMBAT_RULES.md §2.3 with the §14 clarifications.
 * Pure: never mutates its inputs, never reads the clock or global randomness.
 */
import { ARENAS, ROUND_EVENT_CONFIG } from './arenas.js';
import {
  BILLI_OUTCOME_TABLE,
  BLUFFS,
  CHARACTERS,
  COMBOS,
  INTERACTIONS,
  LIMITS,
  MODES,
  PASSIVES,
  PREDICTION,
  getRoundActionConfig,
} from './config.js';
import {
  absorbWithShields,
  addShield,
  clamp,
  cloneState,
  getStatus,
  hasStatus,
  opponentOf,
  roundHalfUp,
} from './helpers.js';
import { createRecordingRandom } from './random.js';
import { normalizeState } from './state.js';
import type {
  ActionCategory,
  ActionId,
  ComboId,
  CombatEvent,
  DamageModifier,
  MatchOutcome,
  MatchState,
  PassiveId,
  PlayerIndex,
  PlayerState,
  RandomSource,
  RoundActionId,
  RoundResolution,
  RoundSubmission,
  ShieldSource,
  StatusId,
} from './types.js';
import { CombatRuleError } from './types.js';
import { getEffectiveManaCost, validateRoundAction } from './validation.js';

const PLAYERS: readonly PlayerIndex[] = [0, 1];

interface PendingHeal {
  player: PlayerIndex;
  source: ActionId | 'healing_spring';
  amount: number;
}

function removeStatus(
  p: PlayerState,
  status: StatusId,
  reason: 'expired' | 'consumed' | 'cleansed',
  events: CombatEvent[],
): void {
  if (!hasStatus(p, status)) return;
  p.statuses = p.statuses.filter((s) => s.id !== status);
  events.push({ type: 'STATUS_REMOVED', player: p.index, status, reason });
}

function incrementActionCount(p: PlayerState, actionId: RoundActionId): void {
  if (actionId === 'hesitate') return;
  p.stats.actionCounts[actionId] = (p.stats.actionCounts[actionId] ?? 0) + 1;
}

interface PredictionOutcome {
  predicted: ActionCategory;
  actual: ActionCategory;
  correct: boolean;
  foiledByDecoy: boolean;
  manaGained: number;
}

interface Hit {
  attacker: PlayerIndex;
  target: PlayerIndex;
  base: number;
  modifiers: DamageModifier[];
  total: number;
  consumeFrozen: boolean;
  consumeSoaked: boolean;
  /** Burning consumed by an Overload or Steam combo. */
  consumeBurning: boolean;
  combo: { id: ComboId; bonus: number } | null;
  consumedGuard: boolean;
  healthDamage: number;
}

export function resolveRound(
  rawInput: MatchState,
  actions: readonly [RoundSubmission, RoundSubmission],
  rng: RandomSource,
): RoundResolution {
  // 1–2. Load canonical state (upgrading v1 states) and revalidate both actions against it.
  if (rawInput.phase !== 'planning') {
    throw new CombatRuleError('match_finished', 'Round cannot be resolved: match is finished');
  }
  const input = normalizeState(rawInput);
  for (const i of PLAYERS) {
    const v = validateRoundAction(input, i, actions[i]);
    if (!v.ok) throw new CombatRuleError(v.reason, `Player ${i} action rejected: ${v.reason}`);
  }

  const snapshot = cloneState(input); // pre-round snapshot for modifiers and DoT eligibility
  const state = cloneState(input);
  const R = state.round;
  const arena = ARENAS[state.arenaId];
  const roundEvent = state.roundEvent;
  const events: CombatEvent[] = [];
  const random = createRecordingRandom(rng);
  const ids: [RoundActionId, RoundActionId] = [actions[0].actionId, actions[1].actionId];
  const preds: [ActionCategory | null, ActionCategory | null] = [
    actions[0].prediction ?? null,
    actions[1].prediction ?? null,
  ];
  const cfgs = [getRoundActionConfig(ids[0]), getRoundActionConfig(ids[1])] as const;
  const maxHealth = state.maxHealth;
  const chargeDivisor = MODES[state.options.mode].chargeDamageDivisor;
  const pl = (i: PlayerIndex): PlayerState => state.players[i];
  const passiveOf = (i: PlayerIndex): PassiveId => CHARACTERS[pl(i).characterId].passive;
  const snapStacks = (i: PlayerIndex): number => snapshot.players[i].passive.stacks;
  const passiveEvent = (
    player: PlayerIndex,
    passive: PassiveId,
    effect: Extract<CombatEvent, { type: 'PASSIVE_TRIGGERED' }>['effect'],
    stacks: number,
  ): void => {
    events.push({ type: 'PASSIVE_TRIGGERED', player, passive, effect, stacks });
  };
  const grantShield = (
    i: PlayerIndex,
    amount: number,
    durationRounds: number,
    source: ShieldSource,
  ): void => {
    addShield(pl(i), amount, R + durationRounds, source, events, arena.shieldBonus);
  };
  const chargeMultiplier =
    roundEvent?.id === 'magical_eclipse' ? ROUND_EVENT_CONFIG.eclipseChargeMultiplier : 1;

  events.push({ type: 'ROUND_RESOLUTION_STARTED', round: R });
  for (const i of PLAYERS) {
    events.push({ type: 'ACTION_REVEALED', player: i, actionId: ids[i], prediction: preds[i] });
  }

  // 3. Deduct costs (Chaos Round applied, plus the prediction surcharge), start cooldowns, count usage.
  for (const i of PLAYERS) {
    const p = pl(i);
    const cfg = cfgs[i];
    if (cfg.chargeCost > 0) {
      p.ultimateCharge = clamp(p.ultimateCharge - cfg.chargeCost, 0, LIMITS.maxUltimateCharge);
      events.push({ type: 'ULTIMATE_SPENT', player: i, actionId: cfg.id, amount: cfg.chargeCost });
    }
    const surcharge = preds[i] === null ? 0 : PREDICTION.surcharge;
    const amount = getEffectiveManaCost(snapshot, cfg.id) + surcharge;
    if (amount > 0) {
      p.mana = clamp(p.mana - amount, 0, LIMITS.maxMana);
      events.push({
        type: 'MANA_SPENT',
        player: i,
        actionId: cfg.id,
        amount,
        predictionSurcharge: surcharge,
        manaAfter: p.mana,
      });
    }
    if (cfg.cooldown > 0) p.cooldowns[cfg.id] = R + cfg.cooldown + 1;
    incrementActionCount(p, ids[i]);
  }

  // 4. Defensive setup: shields, dodge stance, Billi summon outcome, Decoy.
  const pendingHeals: PendingHeal[] = [];
  for (const i of PLAYERS) {
    const p = pl(i);
    const cfg = cfgs[i];
    if (cfg.shield) {
      const passiveAmount =
        cfg.id === 'stone_wall' && passiveOf(i) === 'unbreakable'
          ? PASSIVES.unbreakable.stoneWallShield
          : null;
      grantShield(
        i,
        passiveAmount ?? cfg.shield.amount,
        cfg.shield.durationRounds,
        cfg.shield.source,
      );
    }
    if (cfg.id === 'dodge') events.push({ type: 'DODGE_PREPARED', player: i });
    if (cfg.id === 'decoy_spell' && preds[opponentOf(i)] !== null) {
      grantShield(i, BLUFFS.decoyShield, BLUFFS.decoyShieldDurationRounds, 'decoy_spell');
      events.push({ type: 'DECOY_TRIGGERED', player: i, foiledPlayer: opponentOf(i) });
    }
    if (cfg.id === 'billi_summon') {
      const outcome = BILLI_OUTCOME_TABLE[random.nextInt(BILLI_OUTCOME_TABLE.length)];
      if (!outcome) throw new CombatRuleError('invalid_state', 'Billi outcome table is empty');
      p.billiCompanion = true;
      events.push({ type: 'BILLI_SUMMONED', player: i, outcome: outcome.id });
      if (outcome.shield)
        grantShield(i, outcome.shield.amount, outcome.shield.durationRounds, 'billi_summon');
      if (outcome.setsGuard) {
        p.billiGuard = true;
        events.push({ type: 'BILLI_GUARD_SET', player: i });
      }
      if (outcome.heal > 0)
        pendingHeals.push({ player: i, source: 'billi_summon', amount: outcome.heal });
    }
  }

  // 5. Counterspells, reflections, then dodges.
  const cancelled: [boolean, boolean] = [false, false];
  const dodged: [boolean, boolean] = [false, false]; // dodged[i]: player i's attack was dodged
  const reflectedDamage: [number, number] = [0, 0]; // reflectedDamage[i]: damage player i reflects
  const dodgeRefund: [number, number] = [0, 0];
  const becameElusive: [boolean, boolean] = [false, false];
  for (const i of PLAYERS) {
    if (ids[i] !== 'counterspell') continue;
    const opp = opponentOf(i);
    const incoming = cfgs[opp];
    if (incoming.targetsOpponent && incoming.counterable) {
      cancelled[opp] = true;
      pl(i).stats.successfulCounters += 1;
      events.push({
        type: 'COUNTERSPELL_SUCCESS',
        player: i,
        cancelledPlayer: opp,
        cancelledActionId: incoming.id,
      });
    } else {
      events.push({ type: 'COUNTERSPELL_FIZZLED', player: i });
    }
  }
  for (const i of PLAYERS) {
    if (ids[i] !== 'spell_reflection') continue;
    const opp = opponentOf(i);
    const incoming = cfgs[opp];
    if (incoming.targetsOpponent && incoming.reflectable && !cancelled[opp]) {
      cancelled[opp] = true;
      reflectedDamage[i] = roundHalfUp(incoming.baseDamage * BLUFFS.reflectionFraction);
      events.push({
        type: 'SPELL_REFLECTED',
        player: i,
        attacker: opp,
        reflectedActionId: incoming.id,
        damage: reflectedDamage[i],
      });
    }
  }
  for (const i of PLAYERS) {
    if (ids[i] !== 'dodge') continue;
    const opp = opponentOf(i);
    const p = pl(i);
    if (cfgs[opp].targetsOpponent && !cancelled[opp] && !cfgs[opp].ignoresDodge) {
      dodged[opp] = true;
      p.stats.successfulDodges += 1;
      if (passiveOf(i) === 'elusive_presence') {
        dodgeRefund[i] = PASSIVES.elusive_presence.dodgeRefund;
        becameElusive[i] = true;
      }
      p.hasSuccessfulDodge = true;
      events.push({ type: 'ATTACK_DODGED', attacker: opp, defender: i, actionId: cfgs[opp].id });
    } else {
      events.push({ type: 'DODGE_WASTED', player: i });
    }
  }

  // 6. Outgoing damage from the same pre-damage snapshot.
  const resolved: [boolean, boolean] = [false, false]; // attack hit (not cancelled/dodged/reflected)
  const fullCharge: [boolean, boolean] = [false, false]; // Stormcaller cast at full Charge
  const dealtThisRound: [number, number] = [0, 0];
  const receivedThisRound: [number, number] = [0, 0];
  const hits: Hit[] = [];
  for (const i of PLAYERS) {
    const cfg = cfgs[i];
    const pid = passiveOf(i);
    if (
      pid === 'charged_energy' &&
      cfg.targetsOpponent &&
      cfg.element === 'lightning' &&
      snapStacks(i) >= PASSIVES.charged_energy.maxCharge
    ) {
      // Cast at full Charge: spend it whether or not the attack lands.
      fullCharge[i] = true;
      pl(i).passive.stacks = 0;
      passiveEvent(i, pid, 'stacks_spent', 0);
    }
    if (!cfg.targetsOpponent || cancelled[i] || dodged[i]) continue;
    resolved[i] = true;
    const target = opponentOf(i);
    const targetSnap = snapshot.players[target];
    const modifiers: DamageModifier[] = [];
    let consumeFrozen = false;
    let consumeSoaked = false;
    let consumeBurning = false;
    let combo: { id: ComboId; bonus: number } | null = null;
    if (cfg.id === 'fireball' && hasStatus(targetSnap, 'frozen')) {
      modifiers.push({
        kind: 'percent',
        source: 'frozen_bonus',
        value: INTERACTIONS.fireballFrozenPercent,
      });
      consumeFrozen = true;
    }
    if (cfg.soakedBonus > 0 && hasStatus(targetSnap, 'soaked')) {
      modifiers.push({
        kind: 'flat',
        source: 'soaked_bonus',
        value: cfg.soakedBonus + arena.soakedBonusExtra,
      });
      consumeSoaked = true;
    }
    for (const id of ['overload', 'shatter', 'steam'] as const) {
      const c = COMBOS[id];
      if (cfg.element !== c.element || !hasStatus(targetSnap, c.requires)) continue;
      combo = { id, bonus: c.bonus };
      modifiers.push({ kind: 'flat', source: 'combo', value: c.bonus });
      if (c.requires === 'soaked') consumeSoaked = true;
      else consumeBurning = true;
    }
    const arenaBonus = arena.elementDamage[cfg.element] ?? 0;
    if (arenaBonus !== 0) modifiers.push({ kind: 'flat', source: 'arena', value: arenaBonus });
    if (roundEvent?.id === 'elemental_surge' && roundEvent.element === cfg.element) {
      modifiers.push({
        kind: 'flat',
        source: 'round_event',
        value: ROUND_EVENT_CONFIG.surgeDamageBonus,
      });
    }
    if (pid === 'rising_flames' && cfg.element === 'fire' && snapStacks(i) > 0) {
      modifiers.push({
        kind: 'flat',
        source: 'rising_flames',
        value: snapStacks(i) * PASSIVES.rising_flames.damagePerHeat,
      });
      passiveEvent(i, pid, 'bonus_applied', snapStacks(i));
    }
    if (pid === 'frozen_focus' && cfg.element === 'ice' && hasStatus(targetSnap, 'frozen')) {
      modifiers.push({
        kind: 'flat',
        source: 'frozen_focus',
        value: PASSIVES.frozen_focus.bonusVsFrozen,
      });
      passiveEvent(i, pid, 'bonus_applied', 0);
    }
    if (fullCharge[i]) {
      modifiers.push({
        kind: 'flat',
        source: 'charged_energy',
        value: PASSIVES.charged_energy.bonusAtFullCharge,
      });
      passiveEvent(i, pid, 'bonus_applied', PASSIVES.charged_energy.maxCharge);
    }
    if (pid === 'elusive_presence' && snapshot.players[i].passive.elusiveRound === R) {
      modifiers.push({
        kind: 'flat',
        source: 'elusive',
        value: PASSIVES.elusive_presence.attackBonus,
      });
      passiveEvent(i, pid, 'bonus_applied', 0);
    }
    // Billi Guard may have been set this round in step 4 (COMBAT_RULES §14.6).
    const consumedGuard = pl(target).billiGuard;
    if (consumedGuard) {
      modifiers.push({
        kind: 'flat',
        source: 'billi_guard',
        value: -INTERACTIONS.billiGuardReduction,
      });
    }
    const pct = modifiers.reduce((s, m) => (m.kind === 'percent' ? s + m.value : s), 0);
    const flat = modifiers.reduce((s, m) => (m.kind === 'flat' ? s + m.value : s), 0);
    const total = roundHalfUp(Math.max(0, cfg.baseDamage * (1 + pct) + flat));
    hits.push({
      attacker: i,
      target,
      base: cfg.baseDamage,
      modifiers,
      total,
      consumeFrozen,
      consumeSoaked,
      consumeBurning,
      combo,
      consumedGuard,
      healthDamage: 0,
    });
  }

  // 7. Shields absorb first, then both players' health damage as one simultaneous batch (no clamp yet).
  const batchDamage: [number, number] = [0, 0]; // health damage received in the batch
  for (const hit of hits) {
    const t = pl(hit.target);
    const a = pl(hit.attacker);
    const absorbed = absorbWithShields(t, hit.total);
    const remaining = hit.total - absorbed;
    const healthDamage = Math.min(remaining, Math.max(0, t.health));
    hit.healthDamage = healthDamage;
    t.health -= remaining;
    a.stats.damageDealt += healthDamage;
    t.stats.damageReceived += healthDamage;
    t.stats.shieldAbsorbed += absorbed;
    dealtThisRound[hit.attacker] += healthDamage;
    receivedThisRound[hit.target] += healthDamage;
    batchDamage[hit.target] += healthDamage;
    if (hit.combo !== null) {
      events.push({
        type: 'COMBO_TRIGGERED',
        attacker: hit.attacker,
        target: hit.target,
        combo: hit.combo.id,
        bonus: hit.combo.bonus,
      });
    }
    events.push({
      type: 'DAMAGE_DEALT',
      attacker: hit.attacker,
      target: hit.target,
      actionId: cfgs[hit.attacker].id,
      baseDamage: hit.base,
      modifiers: hit.modifiers,
      totalDamage: hit.total,
      absorbedByShield: absorbed,
      healthDamage,
      healthAfter: Math.max(0, t.health),
    });
    if (hit.consumedGuard) {
      t.billiGuard = false;
      events.push({
        type: 'BILLI_GUARD_CONSUMED',
        player: hit.target,
        reducedBy: INTERACTIONS.billiGuardReduction,
      });
    }
    if (hit.consumeFrozen) removeStatus(t, 'frozen', 'consumed', events);
    if (hit.consumeSoaked) removeStatus(t, 'soaked', 'consumed', events);
    if (hit.consumeBurning) removeStatus(t, 'burning', 'consumed', events);
  }
  // Spell Reflection damage passes through shields.
  for (const i of PLAYERS) {
    const damage = reflectedDamage[i];
    if (damage <= 0) continue;
    const attacker = opponentOf(i);
    const t = pl(attacker);
    const healthDamage = Math.min(damage, Math.max(0, t.health));
    t.health -= damage;
    pl(i).stats.damageDealt += healthDamage;
    t.stats.damageReceived += healthDamage;
    dealtThisRound[i] += healthDamage;
    receivedThisRound[attacker] += healthDamage;
    batchDamage[attacker] += healthDamage;
    events.push({
      type: 'DAMAGE_DEALT',
      attacker: i,
      target: attacker,
      actionId: 'spell_reflection',
      baseDamage: damage,
      modifiers: [],
      totalDamage: damage,
      absorbedByShield: 0,
      healthDamage,
      healthAfter: Math.max(0, t.health),
    });
  }

  // Passive progress after the damage batch: gains first, then losses.
  for (const hit of hits) {
    const i = hit.attacker;
    const pid = passiveOf(i);
    const p = pl(i);
    const cfg = cfgs[i];
    if (pid === 'rising_flames' && cfg.element === 'fire') {
      p.passive.stacks = Math.min(PASSIVES.rising_flames.maxHeat, p.passive.stacks + 1);
      passiveEvent(i, pid, 'stack_gained', p.passive.stacks);
    } else if (pid === 'charged_energy' && cfg.element === 'lightning' && !fullCharge[i]) {
      p.passive.stacks = Math.min(PASSIVES.charged_energy.maxCharge, p.passive.stacks + 1);
      passiveEvent(i, pid, 'stack_gained', p.passive.stacks);
    } else if (
      pid === 'soul_harvest' &&
      hit.healthDamage >= PASSIVES.soul_harvest.damageThreshold
    ) {
      p.passive.stacks = Math.min(PASSIVES.soul_harvest.maxSouls, p.passive.stacks + 1);
      passiveEvent(i, pid, 'stack_gained', p.passive.stacks);
    }
  }
  for (const hit of hits) {
    const v = hit.target;
    if (passiveOf(v) === 'rising_flames' && cfgs[hit.attacker].element === 'ice') {
      const lost = pl(v).passive.stacks;
      pl(v).passive.stacks = 0;
      if (lost > 0) passiveEvent(v, 'rising_flames', 'stacks_lost', 0);
    }
  }
  for (const i of PLAYERS) {
    const p = pl(i);
    if (
      passiveOf(i) === 'unbreakable' &&
      !p.passive.unbreakableUsed &&
      batchDamage[i] > 0 &&
      p.health >= 1 &&
      p.health <= PASSIVES.unbreakable.healthThreshold
    ) {
      p.passive.unbreakableUsed = true;
      grantShield(
        i,
        PASSIVES.unbreakable.emergencyShield,
        PASSIVES.unbreakable.emergencyShieldDurationRounds,
        'unbreakable',
      );
      passiveEvent(i, 'unbreakable', 'emergency_shield', 0);
    }
  }

  // 8. Healing and utility outcomes, then clamp health and mana.
  for (const i of PLAYERS) {
    const cfg = cfgs[i];
    if (cfg.selfHeal > 0 && !cancelled[i]) {
      pendingHeals.push({ player: i, source: cfg.id, amount: cfg.selfHeal });
    }
    if (!resolved[i] || cfg.healOnHit <= 0) continue;
    let amount = cfg.healOnHit + (arena.elementHeal[cfg.element] ?? 0);
    if (passiveOf(i) === 'soul_harvest' && cfg.element === 'shadow' && snapStacks(i) > 0) {
      amount += snapStacks(i) * PASSIVES.soul_harvest.healPerSoul;
      passiveEvent(i, 'soul_harvest', 'bonus_applied', snapStacks(i));
    }
    pendingHeals.push({ player: i, source: cfg.id, amount });
  }
  for (const heal of pendingHeals) {
    const p = pl(heal.player);
    const cursed = hasStatus(p, 'cursed');
    const amount = cursed
      ? roundHalfUp(heal.amount * INTERACTIONS.curseHealMultiplier)
      : heal.amount;
    if (cursed) removeStatus(p, 'cursed', 'consumed', events);
    const before = p.health;
    p.health = Math.min(maxHealth, p.health + amount);
    p.stats.healingDone += p.health - before;
    events.push({
      type: 'HEALED',
      player: heal.player,
      source: heal.source,
      requested: heal.amount,
      amount,
      reducedByCurse: cursed,
      healthAfter: clamp(p.health, 0, maxHealth),
    });
  }
  // Water Surge cleanses the caster's own Burning unless the Water Surge was countered.
  for (const i of PLAYERS) {
    if (cfgs[i].cleansesCasterBurning && !cancelled[i])
      removeStatus(pl(i), 'burning', 'cleansed', events);
  }
  // Mana steal is simultaneous: both amounts are computed from post-cost mana before either applies.
  const steal: [number, number] = [0, 0];
  for (const i of PLAYERS) {
    if (resolved[i] && cfgs[i].manaSteal > 0)
      steal[i] = Math.min(cfgs[i].manaSteal, pl(opponentOf(i)).mana);
  }
  if (steal[0] > 0 || steal[1] > 0) {
    const afterLoss: [number, number] = [pl(0).mana - steal[1], pl(1).mana - steal[0]];
    for (const i of PLAYERS) {
      if (steal[i] === 0) continue;
      const gained = Math.min(steal[i], LIMITS.maxMana - afterLoss[i]);
      pl(i).stats.manaStolen += steal[i];
      events.push({
        type: 'MANA_STOLEN',
        thief: i,
        victim: opponentOf(i),
        amount: steal[i],
        gained,
      });
    }
    for (const i of PLAYERS) {
      pl(i).mana = clamp(afterLoss[i] + steal[i], 0, LIMITS.maxMana);
    }
  }
  // Fake Ultimate: punishes an opponent who chose a defence action.
  for (const i of PLAYERS) {
    if (ids[i] !== 'fake_ultimate') continue;
    const opp = opponentOf(i);
    const punished = cfgs[opp].category === 'defence';
    let drained = 0;
    let gained = 0;
    if (punished) {
      drained = Math.min(BLUFFS.fakeUltimateDrain, pl(opp).mana);
      pl(opp).mana -= drained;
      gained = Math.min(BLUFFS.fakeUltimateGain, LIMITS.maxMana - pl(i).mana);
      pl(i).mana += gained;
    }
    events.push({
      type: 'FAKE_ULTIMATE_REVEALED',
      player: i,
      punished,
      manaDrained: drained,
      manaGained: gained,
    });
  }
  for (const i of PLAYERS) {
    if (dodgeRefund[i] > 0) {
      pl(i).mana = clamp(pl(i).mana + dodgeRefund[i], 0, LIMITS.maxMana);
      events.push({
        type: 'MANA_REFUNDED',
        player: i,
        amount: dodgeRefund[i],
        reason: 'shadow_mage_dodge',
      });
      passiveEvent(i, 'elusive_presence', 'refund', 0);
    }
    if (becameElusive[i]) {
      pl(i).passive.elusiveRound = R + 1;
      passiveEvent(i, 'elusive_presence', 'elusive', 0);
    }
  }
  // Prediction results (§15.5): mana now, charge in step 11.
  const predictions: [PredictionOutcome | null, PredictionOutcome | null] = [null, null];
  for (const i of PLAYERS) {
    const predicted = preds[i];
    if (predicted === null) continue;
    const opp = opponentOf(i);
    const actual = cfgs[opp].category;
    const foiledByDecoy = ids[opp] === 'decoy_spell';
    const correct = !foiledByDecoy && predicted === actual;
    let manaGained = 0;
    if (correct) {
      const before = pl(i).mana;
      pl(i).mana = clamp(before + PREDICTION.manaReward, 0, LIMITS.maxMana);
      manaGained = pl(i).mana - before;
    } else {
      pl(i).predictionReadyOnRound = R + 1 + PREDICTION.lockoutRounds;
    }
    predictions[i] = { predicted, actual, correct, foiledByDecoy, manaGained };
  }
  for (const i of PLAYERS) {
    const p = pl(i);
    p.health = clamp(p.health, 0, maxHealth);
    p.mana = clamp(p.mana, 0, LIMITS.maxMana);
  }

  // 9–10. Tick DoTs that were active before this round (and not cleansed), then apply new statuses.
  for (const i of PLAYERS) {
    const p = pl(i);
    const wasBurning = hasStatus(snapshot.players[i], 'burning');
    const burning = getStatus(p, 'burning');
    if (!wasBurning || !burning) continue;
    const dmg = INTERACTIONS.burnTickDamage + arena.burnTickBonus;
    const absorbed = absorbWithShields(p, dmg);
    const remaining = dmg - absorbed;
    const healthDamage = Math.min(remaining, p.health);
    p.health = clamp(p.health - remaining, 0, maxHealth);
    p.stats.damageReceived += healthDamage;
    p.stats.shieldAbsorbed += absorbed;
    pl(burning.sourcePlayer).stats.damageDealt += healthDamage;
    receivedThisRound[i] += healthDamage;
    dealtThisRound[burning.sourcePlayer] += healthDamage;
    events.push({
      type: 'BURN_TICK',
      player: i,
      sourcePlayer: burning.sourcePlayer,
      damage: dmg,
      absorbedByShield: absorbed,
      healthDamage,
      healthAfter: p.health,
    });
  }
  for (const i of PLAYERS) {
    const cfg = cfgs[i];
    if (!resolved[i] || !cfg.appliesStatus) continue;
    const target = pl(opponentOf(i));
    const application = cfg.appliesStatus;
    const extra =
      application.status === 'frozen' && passiveOf(i) === 'frozen_focus'
        ? PASSIVES.frozen_focus.extraFrozenRounds
        : 0;
    let expiresAfterRound = R + application.durationRounds + extra;
    const existing = getStatus(target, application.status);
    if (existing && application.status === 'frozen') {
      expiresAfterRound = Math.max(expiresAfterRound, existing.expiresAfterRound);
    }
    target.statuses = target.statuses.filter((s) => s.id !== application.status);
    target.statuses.push({
      id: application.status,
      appliedRound: R,
      expiresAfterRound,
      sourcePlayer: i,
    });
    events.push({
      type: 'STATUS_APPLIED',
      player: target.index,
      status: application.status,
      expiresAfterRound,
      refreshed: existing !== undefined,
      sourcePlayer: i,
    });
  }

  // End of round: expire statuses and shields whose window ends with this round.
  for (const i of PLAYERS) {
    const p = pl(i);
    for (const s of [...p.statuses]) {
      if (s.expiresAfterRound <= R) removeStatus(p, s.id, 'expired', events);
    }
    const expiring = p.shields.filter((s) => s.expiresAfterRound <= R);
    for (const s of expiring)
      events.push({ type: 'SHIELD_EXPIRED', player: i, source: s.source, amount: s.amount });
    p.shields = p.shields.filter((s) => s.expiresAfterRound > R);
  }

  // 11. Ultimate charge from health damage dealt/received (and correct predictions).
  for (const i of PLAYERS) {
    const p = pl(i);
    const damageGain =
      (Math.floor(dealtThisRound[i] / chargeDivisor) +
        Math.floor(receivedThisRound[i] / chargeDivisor)) *
      chargeMultiplier;
    const outcome = predictions[i];
    const predictionGain = outcome?.correct ? PREDICTION.chargeReward * chargeMultiplier : 0;
    const before = p.ultimateCharge;
    p.ultimateCharge = clamp(before + damageGain, 0, LIMITS.maxUltimateCharge);
    const afterDamage = p.ultimateCharge;
    p.ultimateCharge = clamp(afterDamage + predictionGain, 0, LIMITS.maxUltimateCharge);
    const amount = p.ultimateCharge - before;
    if (amount > 0)
      events.push({ type: 'ULTIMATE_CHARGED', player: i, amount, chargeAfter: p.ultimateCharge });
    if (before < LIMITS.maxUltimateCharge && p.ultimateCharge >= LIMITS.maxUltimateCharge) {
      events.push({ type: 'ULTIMATE_READY', player: i });
    }
    if (outcome) {
      events.push({
        type: 'PREDICTION_RESOLVED',
        player: i,
        predicted: outcome.predicted,
        actual: outcome.actual,
        correct: outcome.correct,
        foiledByDecoy: outcome.foiledByDecoy,
        manaGained: outcome.manaGained,
        chargeGained: p.ultimateCharge - afterDamage,
        readyOnRound: p.predictionReadyOnRound,
      });
    }
  }

  // 12. Win / draw after all simultaneous effects (§16.5: a first double knockout is sudden death).
  const down = [pl(0).health <= 0, pl(1).health <= 0] as const;
  if (down[0] && down[1] && !state.suddenDeath) {
    state.suddenDeath = true;
    for (const i of PLAYERS) {
      pl(i).health = 1;
      pl(i).shields = [];
    }
    events.push({ type: 'SUDDEN_DEATH', round: R });
  } else if (down[0] || down[1]) {
    let outcome: MatchOutcome;
    if (down[0] && down[1]) {
      outcome =
        dealtThisRound[0] === dealtThisRound[1]
          ? { kind: 'draw' }
          : { kind: 'win', winner: dealtThisRound[0] > dealtThisRound[1] ? 0 : 1 };
    } else {
      outcome = { kind: 'win', winner: down[0] ? 1 : 0 };
    }
    state.phase = 'finished';
    state.outcome = outcome;
    events.push({ type: 'MATCH_ENDED', outcome });
  }

  return { state, events, randomDraws: [...random.draws] };
}
