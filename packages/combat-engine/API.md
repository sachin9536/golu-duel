# @golu/combat-engine public API (rules 2.0.0)

Pure functions; inputs are never mutated (results are new objects). See `docs/COMBAT_RULES.md` §15.

```ts
createInitialState(characters: [CharacterId, CharacterId], options?: { arenaId?: ArenaId }): MatchState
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

Config exports (all balance numbers): `RULES_VERSION`, `LIMITS`, `ACTIONS`, `CHARACTERS` (signature, ultimate, passive id),
`PASSIVES`, `PREDICTION`, `BLUFFS`, `INTERACTIONS`, `ARENAS`, `ARENA_POOL`, `ROUND_EVENT_CONFIG`.

New events: `ROUND_EVENT`, `EVENT_EFFECT`, `PREDICTION_RESOLVED`, `DECOY_TRIGGERED`, `FAKE_ULTIMATE_REVEALED`,
`SPELL_REFLECTED`, `PASSIVE_TRIGGERED`. `ACTION_REVEALED` carries `prediction`; `MANA_SPENT` carries `predictionSurcharge`
(`amount` = action cost + surcharge). Reflected damage is a `DAMAGE_DEALT` with attacker = the reflector and
`actionId: 'spell_reflection'` (its `baseDamage` is the reflected amount).

Player index 0 = database slot 1, index 1 = slot 2.
