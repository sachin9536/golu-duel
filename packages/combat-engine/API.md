# @golu/combat-engine public API (rules 2.1.0)

Pure functions; inputs are never mutated (results are new objects). See `docs/COMBAT_RULES.md` §15 and §16.

```ts
createInitialState(characters: [CharacterId, CharacterId], options?: {
  arenaId?: ArenaId;
  options?: Partial<{ mode: 'standard' | 'quick'; turnSeconds: null | 30 }>;
  loadouts?: [ActionId[], ActionId[]];   // exactly 7 distinct DRAFT_POOL picks each; default DEFAULT_SPELLBOOKS
}): MatchState
// Throws CombatRuleError('invalid_state') for invalid options or loadouts. State adds options, maxHealth (100 / 60),
// hazardWarning (null), suddenDeath (false) and players[i].loadout (signature, ultimate, banka_yadav + 7 picks).
// quick: health 60, mana 6, charge-from-damage divisor 1.
// round = 1, phase = 'planning', health 100, mana 5, shield 0, charge 0, no statuses/cooldowns.
// arenaId defaults to 'moonlit_plains'; roundEvent = null; passive {stacks:0, unbreakableUsed:false, elusiveRound:null};
// predictionReadyOnRound = 1.

normalizeState(state: MatchStateLike): MatchState
// Upgrades a 1.0.x state (or passes a 2.x state through) to the canonical v2 shape (§15.7). Deep copy, idempotent.

validateAction(state, player: PlayerIndex, action: SubmittedAction): ActionValidation
// SubmittedAction = { actionId, prediction?: ActionCategory | null }. Honours prediction availability
// ('prediction_unavailable'), the +1 surcharge ('insufficient_mana'), Chaos Round costs and full-bar requirements.
getActionAvailability(state, player): ActionAvailability[]
// One entry per ActionId; adds `category`; `manaCost` is the effective cost this round (no prediction surcharge).
getActionCategory(actionId): ActionCategory                       // 'attack' | 'defence' | 'utility' | 'ultimate'
getEffectiveManaCost(state: { roundEvent }, actionId): number     // Chaos Round applied

resolveRound(state, actions: [SubmittedAction, SubmittedAction], rng: RandomSource): RoundResolution
// Resolves state.round with arena, event, passive, prediction and bluff rules inside the 14 steps of §2.3.
// Throws CombatRuleError if the state is not in 'planning' or an action is invalid.
// Returned state keeps the same round number; phase becomes 'finished' (with outcome) if the match ended.

startNextRound(state, rng: RandomSource): { state: MatchState; events: CombatEvent[] }
// round + 1, +2 mana, then the event draw (rounds divisible by 3). events = ROUND_STARTED, [ROUND_EVENT, EVENT_EFFECT*].
// mana_storm / healing_spring apply here. state.roundEvent is the event of the new round (null otherwise).
// Throws CombatRuleError if phase is 'finished'. Draws from rng only on event rounds.

drawRoundEvent(round: number, rng: RandomSource): RoundEvent | null   // from arenas.ts
isEventRound(round: number): boolean

createSeededRandom(seed: string): RandomSource              // deterministic PRNG (sfc32 over cyrb128)
createRecordingRandom(inner: RandomSource): RandomSource & { draws: number[] }
createScriptedRandom(values: number[]): RandomSource         // tests: returns values in order (each must be < maxExclusive)

totalShield(p: PlayerState): number
hasStatus(p: PlayerState, id: StatusId): boolean
getStatus(p: PlayerState, id: StatusId): StatusEffect | undefined
```

2.1 additions (COMBAT_RULES §16):

- `validateAction` / `getActionAvailability` reject actions outside `players[i].loadout` with `'not_in_loadout'`
  (after `not_your_signature`). `'hesitate'` is rejected as `'unknown_action'`.
- `hesitateAction()`: server-only auto-lock `{ actionId: 'hesitate', prediction: null }` (type `RoundSubmission`);
  `resolveRound` accepts it (0 mana, utility, no effect). It appears only in `ACTION_REVEALED` (`RoundActionId`).
- `startNextRound` events: ROUND_STARTED, ROUND_EVENT, EVENT_EFFECT*, HAZARD_TRIGGERED (every 5th round), HAZARD_WARNING
  (round before). Lightning Strike consumes one `nextInt(2)` after any round-event draws.
- `resolveRound`: COMBO_TRIGGERED (overload/shatter/steam, modifier source 'combo'); a first double knockout emits
  SUDDEN_DEATH (both 1 health, shields cleared, phase stays 'planning'); a second one is decided by damage dealt, else draw.
- `normalizeState` adds options, maxHealth, hazardWarning, suddenDeath and an unrestricted loadout to older states.
- Exports: `DRAFT_POOL`, `DRAFT_PICK_COUNT`, `DEFAULT_SPELLBOOKS`, `isValidLoadout(characterId, picks)`, `buildLoadout`,
  `MODES`, `COMBOS`, `HAZARD_CONFIG`, `HAZARDS`, `HAZARD_IDS`, `isHazardRound`, `getRoundActionConfig`.

Config exports (all balance numbers): `RULES_VERSION`, `LIMITS`, `ACTIONS`, `CHARACTERS` (signature, ultimate, passive id),
`PASSIVES`, `PREDICTION`, `BLUFFS`, `INTERACTIONS`, `ARENAS`, `ARENA_POOL`, `ROUND_EVENT_CONFIG`.

New events: `ROUND_EVENT`, `EVENT_EFFECT`, `PREDICTION_RESOLVED`, `DECOY_TRIGGERED`, `FAKE_ULTIMATE_REVEALED`,
`SPELL_REFLECTED`, `PASSIVE_TRIGGERED`. `ACTION_REVEALED` carries `prediction`; `MANA_SPENT` carries `predictionSurcharge`
(`amount` = action cost + surcharge). Reflected damage is a `DAMAGE_DEALT` with attacker = the reflector and
`actionId: 'spell_reflection'` (its `baseDamage` is the reflected amount).

Player index 0 = database slot 1, index 1 = slot 2.
