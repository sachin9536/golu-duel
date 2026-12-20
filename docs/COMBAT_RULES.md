# Golu Duel — Combat Rules

**Document status:** Initial implementable ruleset  
**Rules version:** 2.0.0 (see §14 clarifications and §15 v2 extensions)  
**Authority:** The server and this document define combat outcomes.

This document intentionally makes the first ruleset smaller and more explicit than a full RPG. Claude Code must not invent undocumented interactions while implementing it.

## 1. Match state

Each player starts with:

| Resource        | Initial value |         Limit |
| --------------- | ------------: | ------------: |
| Health          |           100 |         0–100 |
| Mana            |             5 |          0–10 |
| Shield          |             0 | 0–30 combined |
| Ultimate charge |             0 |         0–100 |

- A match has exactly two players.
- Each player chooses one character before the match starts.
- Both players may choose the same character.
- The match is simultaneous and turn-based.
- Each player submits exactly one primary combat action per round.
- Taunts and cosmetic reactions are not primary combat actions.

## 2. Round lifecycle

### 2.1 Start of round

- Round 1 starts with the initial resources above.
- At the start of every round after Round 1, each player's mana increases by 2, up to the maximum of 10.
- A cooldown of `N` means the ability is unavailable for the next `N` complete rounds after it is used. If it is used in Round `R`, it becomes available again at the start of Round `R + N + 1`. For example, a 1-round cooldown used in Round 3 is unavailable in Round 4 and ready in Round 5. Implement this with an absolute `readyOnRound` value rather than decrementing counters, to avoid off-by-one errors.
- Existing status effects remain active according to their remaining triggers/duration.

### 2.2 Planning and hidden lock-in

- Both clients receive the same public match snapshot, except that a player's own pending action is private to that player.
- A player selects one action from the actions available to their character and shared spellbook.
- The client sends only an action ID and the minimum required validated selection data. It must not send damage, target health, mana after spending, cooldown values or a claimed outcome.
- The server validates ownership, action availability, mana, cooldown and current round.
- If validation fails, the server rejects the submission and the player may choose again.
- If validation succeeds, the server locks that player's action. The player cannot replace it.
- The opponent receives only an `opponent_action_locked` notification, not the action ID or payload.
- No action is revealed until both players are locked.
- Do not add a mandatory short turn timer in v1. A match may wait while a player is away; the other player can leave the lobby or wait. Reconnection must restore the current phase.

### 2.3 Resolution order

When both actions are locked, the server resolves the round once, in this order:

1. Load the canonical match state and both locked actions.
2. Revalidate both actions against that state; reject corrupt/stale submissions safely.
3. Deduct the mana cost of both accepted actions.
4. Apply defensive setup effects (new shields and defensive stances).
5. Determine whether each incoming direct attack is dodged or countered.
6. Calculate outgoing damage and elemental modifiers for both players from the same pre-damage snapshot.
7. Apply shields, then apply both players' health damage as one simultaneous batch.
8. Apply healing and utility outcomes from actions that successfully resolved. Clamp health to 0–100 and mana to 0–10.
9. Apply newly inflicted status effects. New effects do not tick during the same round in which they are applied unless a specific rule explicitly says otherwise.
10. Apply any end-of-round damage-over-time tick that was already active before this round; decrement its remaining ticks.
11. Add ultimate charge based on damage dealt and received, using the damage that actually passed through shields and affected health.
12. Check win/draw conditions after all simultaneous round effects.
13. Persist the new state and ordered combat event list atomically.
14. Broadcast the resolved state/events to both clients.

Both committed actions resolve in the same round. A player is not prevented from completing their already locked action merely because the opponent's simultaneous action also caused lethal damage.

### 2.4 Win and draw

- If only one player has 0 health after the full round has resolved, the other player wins.
- If both players have 0 health, the match is a draw.
- A match result is persisted exactly once.
- The server, never the client, determines the result.

## 3. Damage, shields and healing

- Damage is a non-negative integer after modifiers and rounding.
- Apply percentage modifiers before flat modifiers, then round to the nearest integer (0.5 rounds upward).
- A shield absorbs damage before health.
- If an incoming hit exceeds the shield, the remainder affects health.
- Combined shield value cannot exceed 30.
- A newly granted shield adds to existing shield up to the cap, unless an ability explicitly says it replaces the shield.
- Shields expire according to their `expiresAfterRound` value, even if not depleted.
- Healing is applied after the round's simultaneous damage batch and cannot raise health above 100.
- Healing cannot revive a player from 0 health after the victory check; therefore, the victory check happens after the resolution pipeline, and a healing action committed in the same round may prevent that player from reaching 0. Implement this consistently by calculating the final health for both players before checking the result.

## 4. Ultimate charge

- Ultimate charge starts at 0 and is capped at 100.
- Award 1 charge per 2 points of health damage dealt and 1 charge per 2 points of health damage received, using integer floor division per round.
- Damage absorbed by shields does not count as health damage for ultimate charge.
- Healing does not generate charge.
- At 100 charge, the player may use their equipped ultimate action.
- Using an ultimate consumes 100 charge.
- The initial shared/personalized ultimate is Banka Yadav Attack. Additional character-specific ultimate variants are a later balancing/content milestone, not a requirement for the first playable build.

## 5. Shared spellbook — initial values

These are starting balance values. Keep them in typed configuration so they can be tuned without changing the engine.

| Action         | Type               | Mana | Base effect                                                      | Cooldown |
| -------------- | ------------------ | ---: | ---------------------------------------------------------------- | -------: |
| Fireball       | Attack / Fire      |    2 | 18 damage; applies Burning                                       |        0 |
| Water Surge    | Attack / Water     |    2 | 12 damage; removes Burning from caster; applies Soaked to target |        0 |
| Ice Shard      | Attack / Ice       |    2 | 14 damage; applies Frozen to target                              |        0 |
| Lightning Bolt | Attack / Lightning |    3 | 20 damage; gains +5 against Soaked and consumes Soaked           |        0 |
| Shadow Drain   | Attack / Shadow    |    3 | 12 damage and heals caster for 5 if the attack resolves          |        0 |
| Stone Wall     | Defence / Earth    |    2 | Grants 16 shield for 2 rounds                                    |  1 round |

### 5.1 Status effects

**Burning**

- Applied by Fireball.
- Deals 3 health damage at the end of each of the next two round resolutions.
- Does not tick in the round in which it is applied.
- Reapplying Burning refreshes it to two remaining ticks; it does not stack multiple Burning effects.
- Water Surge removes Burning from its caster. A later water ability may add other cleanse behavior only after documentation and tests are updated.

**Soaked**

- Applied by Water Surge.
- Lasts until the end of the target's next round resolution or until consumed by Lightning Bolt, whichever happens first.
- Lightning against a Soaked target deals +5 damage (Shock combo, §17.1) and consumes Soaked.

**Frozen**

- Applied by Ice Shard.
- Lasts through the target's next action resolution.
- The target cannot use Dodge while Frozen.
- Fireball against a Frozen target deals +5 flat damage (Melt combo, §17.1) and removes Frozen.
- Frozen does not prevent ordinary attacks or other actions.

**Cursed**

- Applied by Shadow Mage's signature ability.
- The next healing received by the target is reduced by 50%, then Cursed is removed. If no healing occurs, it expires after two round resolutions.

### 5.2 Interaction rules

Only implement these initial interactions:

1. Fireball against Frozen: +5 damage (Melt, §17.1); remove Frozen.
2. Water Surge: cleanse Burning from the caster and apply Soaked to the target.
3. Lightning against Soaked: +5 damage (Shock, §17.1); remove Soaked.
4. Cursed target receives 50% less healing from the next healing event; then remove Cursed.
5. Shields absorb damage before health.

Do not create an exhaustive six-by-six elemental matrix in v1. Other elemental pairings have no special effect unless specified here.

## 6. Defensive actions

**Dodge**

- Cost: 2 mana.
- Effect: avoids one eligible single-target direct attack in the current round.
- Does not avoid Burning ticks or other ongoing status damage.
- Cannot be used while Frozen.
- If the opponent does not use an eligible attack, Dodge is simply spent.
- Banka Yadav Attack is a direct single-target attack and can be dodged.

**Counterspell**

- Cost: 3 mana.
- Effect: cancels one incoming action tagged `counterable` if that action targets the countering player.
- The counter is resolved before damage.
- If there is no eligible incoming action, the mana is still spent.
- Banka Yadav Attack is not counterable.
- A successful counter triggers the dialogue line `beheni pagali hai tumhari`.

**Shield**

- Stone Wall is the basic shared shield.
- The personalized Lallu Defence Manipulator is a stronger shield defined in `PERSONALIZATION.md`.
- Shield value is separate from health and displayed clearly.

## 7. Character roster — v1 baseline

All characters use the shared spellbook, have one passive and one signature action, and may use the shared Banka Yadav ultimate when charged. Character mechanics must be configuration-driven and unit tested.

### Pyromancer

- Role: aggressive damage.
- Passive: Fireball deals +2 damage.
- Signature: Flame Burst — cost 4 mana, 19 fire damage (v2: was 22; 2.1 tuning: 19), applies Burning, 2-round cooldown.

### Frost Witch

- Role: control.
- Passive: Frozen applied by the Frost Witch lasts through the target's next two action resolutions instead of one. Fireball can still remove it.
- Signature: Frost Prison — cost 3 mana, 10 damage and applies Frozen, 2-round cooldown.

### Stormcaller

- Role: burst damage.
- Passive (v1, replaced by Charged Energy in §15.3): the "+2 vs Soaked" bonus no longer exists. Only Sunken Shrine's +2 on a Shock remains (§17.1).
- Signature: Chain Spark — cost 4 mana, 22 lightning damage (2.1 tuning); if the target is Soaked, Shock: consume Soaked and deal +5 (§17.1), 3-round cooldown.

### Necromancer

- Role: sustain.
- Passive: Shadow Drain heals 7 instead of 5.
- Signature: Soul Siphon — cost 4 mana, 16 shadow damage and heals 6, 3-round cooldown.

### Earth Guardian

- Role: protection.
- Passive: Stone Wall grants 20 shield instead of 16.
- Signature: Mountain Guard — cost 3 mana, grants 14 shield for 2 rounds (v2: was 24; 2.1 tuning: 14), 3-round cooldown.

### Shadow Mage

- Role: evasion and disruption.
- Passive: the first successful Dodge in each match costs 1 mana instead of 2.
- Signature: Shadow Curse — cost 3 mana, deals 8 shadow damage and applies Cursed, 2-round cooldown.

## 8. Banka Yadav Attack — shared ultimate

- Name: `Banka Yadav Attack`.
- Type: ultimate, direct single-target attack.
- Cost: 100 ultimate charge; no mana cost.
- Base damage: 36.
- Counterable: no.
- Can be dodged.
- Can be absorbed by shields.
- It does not automatically kill an opponent and has no hidden extra damage.
- Dialogue/announcer line: `banka yadav attack!` or the configured voice line supplied by the players.
- The animation is the most dramatic attack in the first release: arena lighting change, charge-up, impact effect, screen shake (respecting reduced-motion settings) and damage number.

## 9. Personalized combat abilities

The exact phrases, triggers and values are listed in `PERSONALIZATION.md`. The v1 combat effects are:

| Phrase / ability                | Type                   | Initial gameplay effect                                                                |
| ------------------------------- | ---------------------- | -------------------------------------------------------------------------------------- |
| `pagal wagal ho kya`            | Taunt                  | Cosmetic only                                                                          |
| `Banka Yadav Attack`            | Ultimate               | 36 damage, costs full ultimate charge                                                  |
| `Lallu Defence Manipulator`     | Defence                | 20 shield for 2 rounds (2.1 tuning); 3 mana; 3-round cooldown                          |
| `dosto ke sath hu, bahar hu`    | Dodge ability/dialogue | Uses the standard Dodge rules; 2 mana                                                  |
| `beheni pagali hai tumhari`     | Counter reaction       | Dialogue only, triggered after a successful Counterspell                               |
| `shagun to ladki wala naam hai` | Contextual taunt       | Cosmetic only                                                                          |
| `bbby billi dila do`            | Summon / utility       | 3 mana; Savita Billi slashes for 8 (§17.4) and gives one random boon; 4-round cooldown |
| `khushi bhut paise wali hai`    | Utility attack         | 6 damage and steal up to 2 mana; 2 mana; 3-round cooldown                              |
| `birthday bhul gya`             | Taunt                  | Cosmetic only                                                                          |

All of these are available equally to both players.

## 10. Billi summon randomness

> Rules 2.2.0 (§17.4): the summon is now also an 8-damage slash on the opponent (counterable, dodgeable, reflectable). The boon below always applies. The player-facing name is **Savita Billi**; the stable ID stays `billi_summon` and the phrase is unchanged.

- `bbby billi dila do` costs 3 mana and has a 4-round cooldown.
- The server selects exactly one outcome from the configured outcome list:
  1. Heal the summoner for 8 health.
  2. Grant the summoner 10 shield for 2 rounds.
  3. Reduce the opponent's next direct attack by 6 damage.
- The selected outcome is recorded in the round event log.
- Inject a seeded random source into the pure engine so tests are repeatable. Do not use `Math.random()` in the combat engine.
- The cat can remain as a cosmetic companion after being summoned; its visual presence must not create additional hidden gameplay effects.

## 11. Taunts and reactions

- A player may send at most one manual taunt/reaction per round in v1.
- A manual taunt does not consume mana and does not alter combat state.
- Automatic contextual dialogue may also trigger from server combat events, but prevent duplicate spam: use a deterministic priority and at most one automatic dialogue line per player per round.
- Taunts are synchronized through the server and validated against the authenticated user.
- Player-created custom taunts are text-only in v1. They cannot create abilities or alter game rules.

## 12. Initial balancing constraints

- No single attack should be able to deal more than 40 base damage in v1, before documented modifiers.
- Shield cannot exceed 30 combined value.
- Health cannot exceed 100.
- Mana cannot exceed 10 or fall below 0.
- A player cannot submit more than one primary action per round.
- A player cannot use an action while it is on cooldown or unaffordable.
- All action costs, cooldowns and effects are enforced by the server.
- If balance testing changes a value, update this document, the typed ability configuration and tests together.

## 13. Engine test cases

At minimum, test:

- Both actions are hidden until both are locked.
- Duplicate or stale action submissions are rejected.
- Mana costs and regeneration are correct.
- A shield absorbs damage before health.
- Shield cap and expiry work.
- Dodge avoids an eligible direct attack but not Burning.
- Frozen prevents Dodge for the defined duration.
- Counterspell cancels a counterable action but not Banka Yadav Attack.
- Simultaneous lethal attacks produce a draw.
- A committed lifesteal/heal effect resolves according to the batch rules.
- Burning ticks exactly twice after application.
- Water removes Burning from its caster and applies Soaked.
- Lightning gets the Soaked bonus exactly once.
- Fire gets the Frozen bonus and clears Frozen.
- Cooldowns do not lose a turn due to off-by-one errors.
- Billi outcomes are deterministic when supplied with the same test seed.
- Both players have equal access to the same personalized abilities.

## 14. Implementation clarifications (rules version 1.0.1)

The original text left several interactions open. These clarifications were made before the
engine was implemented (see `DECISIONS.md` D-016 – D-030). They are binding for the engine and
its tests. They do not add new mechanics; they only pin down timing and edge cases.

### 14.1 Action catalogue and stable IDs

| Stable ID        | Display                              | Group        |           Mana | Cooldown | Targets opponent | Counterable | Dodgeable |
| ---------------- | ------------------------------------ | ------------ | -------------: | -------: | ---------------- | ----------- | --------- |
| `fireball`       | Fireball                             | spell        |              2 |        0 | yes              | yes         | yes       |
| `water_surge`    | Water Surge                          | spell        |              2 |        0 | yes              | yes         | yes       |
| `ice_shard`      | Ice Shard                            | spell        |              2 |        0 | yes              | yes         | yes       |
| `lightning_bolt` | Lightning Bolt                       | spell        |              3 |        0 | yes              | yes         | yes       |
| `shadow_drain`   | Shadow Drain                         | spell        |              3 |        0 | yes              | yes         | yes       |
| `stone_wall`     | Stone Wall                           | defence      |              2 |        1 | no               | no          | –         |
| `dodge`          | Dodge (`dosto ke sath hu, bahar hu`) | defence      |              2 |        0 | no               | no          | –         |
| `counterspell`   | Counterspell                         | defence      |              3 |        0 | no               | no          | –         |
| `flame_burst`    | Flame Burst (Pyromancer)             | signature    |              4 |        2 | yes              | yes         | yes       |
| `frost_prison`   | Frost Prison (Frost Witch)           | signature    |              3 |        2 | yes              | yes         | yes       |
| `chain_spark`    | Chain Spark (Stormcaller)            | signature    |              4 |        3 | yes              | yes         | yes       |
| `soul_siphon`    | Soul Siphon (Necromancer)            | signature    |              4 |        3 | yes              | yes         | yes       |
| `mountain_guard` | Mountain Guard (Earth Guardian)      | signature    |              3 |        3 | no               | no          | –         |
| `shadow_curse`   | Shadow Curse (Shadow Mage)           | signature    |              3 |        2 | yes              | yes         | yes       |
| `lallu_defence`  | Lallu Defence Manipulator            | golu special |              3 |        3 | no               | no          | –         |
| `billi_summon`   | bbby billi dila do (Savita Billi)    | golu special |              3 |        4 | yes (2.2.0)      | yes (2.2.0) | yes       |
| `khushi_steal`   | khushi bhut paise wali hai           | golu special |              2 |        3 | yes              | yes         | yes       |
| `banka_yadav`    | Banka Yadav Attack                   | ultimate     | 0 (100 charge) |        0 | yes              | **no**      | yes       |

- A player may only use the signature action of the character they selected.
- `dosto ke sath hu, bahar hu` is the personalised name/dialogue of the single standard `dodge`
  action. There is no second dodge action.
- Every action that targets the opponent is a "direct single-target attack" for Dodge and
  for the Billi attack reduction. `khushi_steal` is a direct attack.
- Counterspell can only cancel an action that targets the countering player and is tagged
  counterable. Defensive/self actions (`stone_wall`, `dodge`, `counterspell`,
  `mountain_guard`, `lallu_defence`) never target the opponent, so two
  Counterspells, or a Counterspell against a shield, simply spend their mana.

### 14.2 Spending, cancelling and cooldowns

- Mana (or ultimate charge for `banka_yadav`) is deducted in step 3 for both locked actions.
- An action that is countered or dodged has still been used: its mana/charge is spent and its
  cooldown starts (`readyOnRound = R + cooldown + 1`).
- A countered action is cancelled entirely, including self-effects (e.g. Water Surge's
  self-cleanse, Shadow Drain's heal).
- A dodged attack has no effect on its target (no damage, no status, no mana steal) and
  attack-conditional self-effects (Shadow Drain / Soul Siphon heal) do not happen. Self-effects
  that are not conditional on hitting (Water Surge's cleanse of the caster's own Burning) still
  happen.
- An attack "resolves" (for Shadow Drain/Soul Siphon heals and mana steal) when it is neither
  countered nor dodged, even if a shield absorbs all of its damage.
- At the start of every round after Round 1, mana increases by 2 (max 10). Because the cheapest
  always-available action (Fireball, no cooldown) costs 2, a player always has a legal action.

### 14.3 Timing of durations (absolute rounds)

All durations are stored as absolute round numbers, like cooldowns. "Expires after round X"
means the effect is still active during round X's resolution and is removed at the end of round X.

| Effect applied in round R                                         | Active window                                                         | Removed                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------------------- | --------------------------------------- |
| Stone Wall / Lallu / Mountain Guard / Billi shield "for 2 rounds" | rounds R and R+1 (it protects in R because defensive setup is step 4) | end of R+1 if not depleted              |
| Burning                                                           | ticks at end of R+1 and R+2 (3 damage each)                           | after the R+2 tick                      |
| Soaked                                                            | rounds R+1 (can be consumed)                                          | end of R+1, or when consumed            |
| Frozen (normal)                                                   | planning and resolution of R+1                                        | end of R+1, or when removed by Fireball |
| Frozen (applied by Frost Witch)                                   | R+1 and R+2                                                           | end of R+2, or when removed by Fireball |
| Cursed                                                            | R+1 and R+2                                                           | end of R+2, or when it reduces a heal   |

- Statuses applied in round R are applied in step 9 of round R, so they never influence round
  R's own attack modifiers (all modifiers use the pre-damage snapshot taken at round start).
- Reapplying a status the target already has refreshes it to the full new duration; it does not
  stack. For Frozen, the longer of the existing and new expiry is kept.
- Burning refresh: if a target that is already Burning is hit by a new Burning, the
  pre-existing Burning still ticks at the end of that round, and afterwards the effect is reset
  to two future ticks. (Steps 9/10 are therefore evaluated as: tick pre-existing DoTs, then
  apply/refresh new statuses. This is identical to the listed order in every non-refresh case.)
- Water Surge's self-cleanse happens in step 8, so a cleansed Burning does not tick that round.
- A player cannot use Dodge while Frozen is active at planning time. Validation rejects it.

### 14.4 Damage, shields and healing details

- Damage formula: `round_half_up(max(0, base × (1 + Σ percentage modifiers) + Σ flat modifiers))`.
  Since 2.2.0 there are no percentage modifiers (Fireball vs Frozen is a flat +5): Pyromancer Fireball on a
  Frozen target with 2 Heat = 18 + 5 + 2 = 25.
  Flat modifiers include passive bonuses (+2 Fireball), combo bonuses (+5 each, §17.1) and
  the Billi reduction (−6).
- Shield instances are tracked separately with their own `expiresAfterRound`. A new instance is
  truncated so the combined total never exceeds 30. Damage is absorbed from the
  soonest-expiring instance first.
- Shields absorb all damage including Burning ticks. (Dodge does not avoid Burning, but shields do.)
- Step 7 applies both players' post-shield damage simultaneously without clamping at 0. Step 8
  applies heals, then clamps health to 0–100. Example: a player on 10 health who is hit for 12
  while landing Shadow Drain (heal 5) ends on 10 − 12 + 5 = 3 and survives.
- "Health damage" (for ultimate charge and statistics) is the health actually lost:
  `min(post-shield damage, health immediately before that hit)`.
- Cursed halves the next heal, rounding half up (5 → 3, 7 → 4, 6 → 3, 8 → 4), then is removed.
  A heal in the same round that Cursed is applied happens first (step 8) and is not reduced.

### 14.5 Dodge, Counterspell and the Shadow Mage passive

- Dodge avoids the opponent's direct attack in the same round. If the opponent's action is not
  a direct attack, Dodge is spent with no effect (event `DODGE_WASTED`).
- Shadow Mage passive: Dodge is validated and charged at 2 mana. If it is the Shadow Mage's
  first _successful_ Dodge of the match, 1 mana is refunded in step 8 (event `MANA_REFUNDED`).

### 14.6 Billi summon

- The outcome is drawn once in step 4 using the injected random source: `nextInt(3)` indexes
  the configured outcome list `[heal_8, shield_10, reduce_next_attack_6]`.
- `shield_10`: 10 shield for 2 rounds (applied in step 4, so it protects this round).
- `heal_8`: 8 health in step 8 (subject to Cursed).
- `reduce_next_attack_6`: registers a one-shot "Billi Guard" on the summoner in step 4. The
  next opponent direct attack that resolves against the summoner (including one in the same
  round) is reduced by 6 flat damage; the guard is then consumed. It does not affect Burning
  ticks. It is not consumed by an attack that is dodged or countered. It has no expiry.
- The drawn outcome is emitted in the `BILLI_SUMMONED` event and recorded with the round.

### 14.7 `khushi bhut paise wali hai`

- If it resolves, it deals 6 damage, then in step 8 steals `min(2, opponent mana after step 3)`.
  The caster gains the stolen mana up to 10; overflow is lost.

### 14.8 Ultimate charge

- Charge for a round = `floor(health damage dealt this round / 2) + floor(health damage
received this round / 2)`, capped at 100, awarded in step 11.
- Burning tick damage counts as damage dealt by the player who applied that Burning and as
  damage received by the target.
- `banka_yadav` requires exactly 100 charge at planning time and sets charge to 0 in step 3;
  charge earned in the same round is awarded afterwards in step 11.

### 14.9 Automatic dialogue

The engine emits structured events only. The server maps events to the phrase catalogue with a
deterministic priority and emits at most one automatic dialogue line per player per round.

## 15. Rules version 2.0.0 — arenas, round events, passives, character ultimates, prediction and bluffing

Version 2.0.0 extends the rules above. Where this section conflicts with §1–§14, **this section wins** for
v2 matches. All numbers live in `packages/combat-engine/src/config.ts` and are mirrored in
`docs/UPGRADE_BALANCE.md`. Every new mechanic is symmetric: both players have exactly the same options.

### 15.1 Arenas

- The server chooses one arena when it creates a match. It uses a cryptographically random pick, records
  the choice in the match state (`arenaId`) and in `matches.arena_id`, and shows it to both players before
  character selection.
- The arena never changes during a match.
- Random arena pool (each arena listed with its modifiers):
  - `volcanic_crater`: Fire attacks +3 damage; Burning ticks for 4 instead of 3.
  - `frozen_tundra`: Ice attacks +3 damage; Fire attacks −2 damage.
  - `haunted_forest`: Shadow attacks +2 damage; heals from Shadow actions +2.
  - `storm_temple`: Lightning attacks +3 damage.
  - `royal_palace`: every newly granted shield +4 (before the 30 cap).
  - `sunken_shrine`: Water attacks +3 damage; the Soaked bonus is +2 larger.
- `moonlit_plains` is neutral. It is used only for v1 matches upgraded to v2 and for engine tests; it is
  not in the random pool.
- Arena damage modifiers are flat. They apply after percentage modifiers, together with the other flat
  modifiers, and cannot push damage below 0.
- They apply to every direct attack of that element, including signatures and ultimates. Both players can
  cast shared spells of every element, so no arena favours a player, only a playstyle.

### 15.2 Round events

- On every round whose number is divisible by 3 (3, 6, 9, …), the engine draws one event when that round
  starts.
  - The draw is uniform and uses the injected random source; on the server, that is the recorded seeded
    source of the round being resolved, so the draw appears in `match_rounds.random_draws`.
  - For `elemental_surge`, a second uniform draw picks the element from fire, water, ice, lightning or
    shadow.
- The event is public (`roundEvent` in the state and a `ROUND_EVENT` event), so both players know it
  before choosing. It lasts for that round only.
- Events:
  - `mana_storm`: each player gains +2 extra mana at round start (cap 10).
  - `healing_spring`: each player heals 6 at round start. Cursed applies as for any heal.
  - `magical_eclipse`: ultimate charge gained in this round is doubled (§2.3 step 11). This includes
    prediction charge.
  - `elemental_surge`: attacks of the drawn element deal +4 damage this round.
  - `chaos_round`: every action that costs mana costs 1 less this round, to a minimum of 1. Predictions
    are free since 2.2.0 (§17.2).

### 15.3 Character passives (replace the v1 passives in §7)

Passive progress is public state (`passive`), shown in the battle HUD.

- **Pyromancer — Rising Flames.**
  - Each Fire direct attack she casts that resolves (not dodged, countered or reflected) grants 1 Heat
    after damage, to a maximum of 2.
  - Her Fire attacks deal +1 damage per Heat held at the start of resolution.
  - If an Ice attack against her resolves, she loses all Heat.
- **Frost Witch — Frozen Focus.**
  - Frozen that she applies lasts one extra round (as in v1).
  - Her Ice attacks deal +3 damage against a target that was already Frozen at the start of resolution.
- **Stormcaller — Charged Energy.**
  - Each Lightning attack she casts that resolves grants 1 Charge, to a maximum of 3.
  - A Lightning attack cast while holding 3 Charge deals +8 damage (2.1 tuning). It then spends all Charge and does not
    gain Charge that round.
- **Necromancer — Soul Harvest.**
  - When one of her attacks deals 10 or more health damage, she gains 1 Soul, to a maximum of 3.
  - Heals from her Shadow actions are increased by +1 per Soul held at the start of resolution.
  - Shadow Drain's base heal is 5 in v2; the v1 override to 7 is removed.
- **Earth Guardian — Unbreakable.**
  - Stone Wall grants 18 shield (v1: 20).
  - Once per match: if after the damage batch her health is between 1 and 30 inclusive, she immediately
    gains a 4 shield (2.1 tuning) that lasts until the end of the next round.
- **Shadow Mage — Elusive Presence.**
  - Every successful Dodge (not only the first) refunds 1 mana.
  - It also makes her Elusive for the next round: her direct attacks next round deal +4 damage.

### 15.4 Character ultimates

Each character gets one ultimate in addition to Banka Yadav Attack. The rules for all of them:

- They cost 100 charge and 0 mana and consume all 100 charge.
- They cannot be countered or reflected.
- Arena, event and passive modifiers apply to them.

| Character      | Action ID        | Effect                                                       |
| -------------- | ---------------- | ------------------------------------------------------------ |
| Pyromancer     | `inferno`        | 28 Fire damage; applies Burning                              |
| Frost Witch    | `absolute_zero`  | 22 Ice damage; applies Frozen                                |
| Stormcaller    | `thunder_god`    | 30 Lightning damage; +8 against Soaked (consumes Soaked)     |
| Necromancer    | `deaths_embrace` | 24 Shadow damage; heals the caster 12 if it resolves         |
| Earth Guardian | `titans_bulwark` | Self: grants 20 shield (until end of next round) and heals 6 |
| Shadow Mage    | `shadow_feint`   | 24 Shadow damage that cannot be dodged; applies Cursed       |

Banka Yadav Attack is unchanged: 36 damage, can be dodged, cannot be countered.

### 15.5 Action categories and prediction

Every action has a public category:

- `attack`: every action that targets the opponent for damage, including `khushi_steal` and
  `shadow_curse`.
- `defence`: `stone_wall`, `dodge`, `counterspell`, `mountain_guard`, `lallu_defence` and
  `spell_reflection`.
- `utility`: `billi_summon` (also an 8-damage slash since 2.2.0, still `utility` for prediction, §17.4) and `decoy_spell`.
- `ultimate`: `banka_yadav`, every character ultimate, and `fake_ultimate`.

How prediction works:

- **Submitting.** A player may attach an optional prediction (one category) to their locked action. It is
  hidden exactly like the action and revealed at resolution.
- **Availability.** A prediction is allowed only when `predictionReadyOnRound ≤ round`.
- **Cost.** ~~1 extra mana~~ Free since 2.2.0 (Free Read, §17.2).
- **Correct guess.** If the guess matches the opponent's action category, the predictor gains ~~+2~~ +1 mana (2.2.0)
  (step 8, cap 10) and +10 ultimate charge (step 11, cap 100).
- **Wrong or foiled guess.** ~~Prediction is unavailable next round~~ No penalty and no lockout since 2.2.0 (§17.2).
- **Both players.** If both players predict, each prediction is evaluated independently.
- **Combat effect.** A prediction never changes damage, dodges or counters. Its reward is limited to
  resources.

### 15.6 Bluffing actions (shared by all characters)

| Action ID          | Category | Mana | Cooldown | Effect                                                                                                                                                                                                              |
| ------------------ | -------- | ---: | -------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `decoy_spell`      | utility  |    1 |        2 | If the opponent attached a prediction this round, that prediction automatically fails and the caster gains an 8 shield that lasts until the end of the next round. Otherwise nothing happens.                       |
| `fake_ultimate`    | ultimate |    1 |        3 | Requires 100 ultimate charge but does not spend it. If the opponent's action this round is a `defence` action, the opponent loses 2 mana and the caster gains 2 mana (step 8).                                      |
| `spell_reflection` | defence  |    3 |        3 | Cancels the opponent's counterable direct attack this round. It also deals 50% of that attack's base damage (rounded half up) back to the attacker; this damage passes through shields. It cannot affect ultimates. |

`shadow_feint` (§15.4) is the bluff-themed ultimate.

### 15.7 Upgrading v1 states

The engine accepts a v1 (`1.0.x`) state through `normalizeState()`, which:

- sets `arenaId = 'moonlit_plains'` and `roundEvent = null`;
- gives each player zeroed passive progress and `predictionReadyOnRound = 1`;
- sets `rulesVersion = '2.0.0'`.

From the next resolution onward, the match continues under v2 rules.

### 15.8 Clarifications

These pin down points §15.1–§15.7 left open. They add no new mechanics.

1. **Round-start order.** `ROUND_STARTED.manaGained` reports only the base +2 regeneration. Mana Storm's +2 is
   applied after the regeneration (cap 10) and reported by its own `EVENT_EFFECT`. `EVENT_EFFECT.amount` is the
   amount actually gained or healed (after the cap, and after Cursed for Healing Spring). Healing Spring consumes
   Cursed without a separate `STATUS_REMOVED` event.
2. **Chaos Round and prediction.** The effective cost is `max(1, cost − 1)` for every action with a non-zero mana
   cost; 0-mana ultimates stay free. The prediction surcharge is 0 since 2.2.0. Validation requires
   `effective cost ≤ mana`, otherwise `insufficient_mana`. A prediction attempted while
   `predictionReadyOnRound > round`, or with an unknown category, is `prediction_unavailable`.
3. **Fake Ultimate.** It needs a full (100) bar to be chosen but spends nothing (`requiresCharge`). The drain
   (up to 2, limited by the victim's mana) and the gain (up to 2, limited by the caster's room) are independent.
   A `FAKE_ULTIMATE_REVEALED` event is always emitted, with `punished: false` and zero amounts when it fails.
4. **Decoy Spell.** The 8 shield is granted in step 4 (defensive setup), so it already protects in the cast round.
   The foiled prediction counts as wrong (no reward; no lockout since 2.2.0). A decoy foils the opponent's
   prediction even if the guess was "utility".
5. **Spell Reflection.** It reflects only a counterable, non-ultimate direct attack. The reflected attack is
   cancelled entirely (no status, heal, steal or passive progress, Billi Guard not consumed). Reflected damage is
   `round_half_up(base damage × 0.5)` with no modifiers, bypasses shields, is applied in step 7 with the damage
   batch, and counts as health damage dealt/received for ultimate charge. Against any other action it is spent with
   no effect.
6. **Shadow Feint vs Dodge.** A Dodge against Shadow Feint has no effect (`DODGE_WASTED`): no refund, no Elusive.
7. **Stormcaller Charge.** The 3 Charge are spent when a Lightning direct attack is cast while holding 3, even if
   the attack is later countered, dodged or reflected. The +8 applies only if it resolves. Lightning ultimates
   count as Lightning attacks.
8. **Rising Flames.** Heat gain (Fire direct attack that resolved, ultimates included) is applied first, then Heat
   loss (an Ice direct attack that resolved against her), so a same-round gain and loss ends at 0.
9. **Soul Harvest.** "10 or more health damage" is measured on the health actually lost after shields from that
   one attack. Reflected damage and Burning ticks do not give Souls. Souls and Heat/Charge bonuses use the value
   held at the start of resolution.
10. **Unbreakable.** The emergency 4 shield triggers in step 7 when she lost health in that damage batch
    (including reflected damage) and her unclamped health is 1–30; it never triggers from a Burning tick or when
    she was not damaged. It can absorb the Burning tick of the same round. It lasts through the next round
    (`expiresAfterRound = R + 1`). It is not consumed if she dies.
11. **Arena shield bonus.** Royal Palace adds +4 to every newly granted shield, including Decoy, Unbreakable and
    Titan's Bulwark, before the 30 cap. Sunken Shrine's +2 is added to the Soaked bonus modifier of every Soaked
    bonus (including Thunder God).
12. **Passive and event modifiers on ultimates.** Every direct attack ultimate receives arena, event and passive
    flat modifiers, including Elusive and Frozen Focus. Fireball's Melt (+5 vs Frozen, §17.1) stays Fireball-only.
13. **Magical Eclipse.** The multiplier doubles the damage-based charge and the prediction charge before the 100
    cap. `PREDICTION_RESOLVED.chargeGained` is the amount actually added after the cap.
14. **Prediction timing.** The mana reward is applied in step 8 (after mana steal and fake-ultimate drain), the
    charge reward in step 11, and `PREDICTION_RESOLVED` is emitted in step 11 after `ULTIMATE_CHARGED`. A wrong or
    foiled guess sets `predictionReadyOnRound = R + 1 + lockoutRounds` (`lockoutRounds` is 0 since 2.2.0, so the field is left unchanged). A prediction does not expire or change when
    the match ends.
15. **Elusive Presence.** Every successful Dodge refunds 1 mana in step 8 and sets `elusiveRound = R + 1`. The
    +4 applies to her direct attacks in that round, ultimates included.
16. **Titan's Bulwark** heals 6 in step 8 (subject to Cursed, same as any heal) and grants its 20 shield in step 4.
17. **v1 states in `resolveRound`.** `resolveRound` and `startNextRound` call `normalizeState()` first, so a v1
    state is upgraded transparently and the returned state has `rulesVersion = '2.0.0'`.

### 15.9 Balance tuning (simulation)

After the first simulator runs (`docs/UPGRADE_BALANCE.md`), these numbers were changed from the original v2 draft.
They are the values in `packages/combat-engine/src/config.ts` and override anything written earlier in this file:

| Value                         | Draft | Now |
| ----------------------------- | ----- | --- |
| Rising Flames max Heat        | 3     | 2   |
| Flame Burst damage            | 22    | 20  |
| Unbreakable Stone Wall shield | 20    | 18  |
| Unbreakable emergency shield  | 12    | 6   |
| Mountain Guard shield         | 24    | 20  |
| Titan's Bulwark shield        | 30    | 26  |

Rules 2.1.0 retuned eight more numbers after the 2.1 simulation (`docs/UPGRADE_BALANCE.md` "2.1 tuning"): Flame Burst
19, Chain Spark 22, Charged Energy bonus +8, Mountain Guard 14, Lallu Defence 20, Titan's Bulwark 20 shield and 6 heal,
Unbreakable emergency shield 4. These override the table above and any older number in this file.

## 16. Rules version 2.1.0 — match options, spellbook draft, arena hazards, element combos, sudden death, turn timer

Version 2.1.0 extends §15. Where this section conflicts with earlier sections, **this section wins** for 2.1
matches. All numbers live in `packages/combat-engine/src/config.ts` and `arenas.ts` and are mirrored in
`docs/UPGRADE_BALANCE.md` §16. Every mechanic is symmetric between the two players.

### 16.1 Match options

- The match creator chooses the options when creating a duel; both players see them. They are stored in the state
  as `options: { mode: 'standard' | 'quick', turnSeconds: null | 30 }`.
- `standard`: unchanged (100 maximum and starting health, 5 starting mana).
- `quick`: maximum and starting health 60, starting mana 6, and ultimate charge gain doubled (the damage-to-charge
  divisor drops from 2 to 1; prediction charge is unchanged). Every rule that referred to maximum health (heals,
  clamps) uses the per-match value `state.maxHealth`.
- `turnSeconds` is enforced by the server, not the engine (§16.6).

### 16.2 Spellbook (draft)

- Draft pool (14): `fireball`, `water_surge`, `ice_shard`, `lightning_bolt`, `shadow_drain`, `stone_wall`, `dodge`,
  `counterspell`, `lallu_defence`, `billi_summon`, `khushi_steal`, `decoy_spell`, `fake_ultimate`,
  `spell_reflection`.
- During character select each player picks exactly 7 distinct actions from the pool. Always included and not
  counted: the character's signature, the character's own ultimate and `banka_yadav`. A hand therefore has 10
  actions. Validation rejects any other action with the new reason `not_in_loadout`.
- `config.ts` exports `DEFAULT_SPELLBOOKS` (one preset per character) for a one-tap "use recommended".
- Loadouts are private during setup. `createInitialState` writes both to the state (`players[i].loadout`, the full
  10-action hand), where they become public.
- `normalizeState` gives an older state `loadout` = every public action (no restriction), `options` =
  `{ mode: 'standard', turnSeconds: null }` and `maxHealth` = 100.

### 16.3 Arena hazards

- Every arena except `moonlit_plains` has one hazard. It triggers at the start of every round divisible by 5
  (5, 10, 15, …), in `startNextRound` after mana regeneration and after the round event.
- In the round before (a round R with `(R + 1) % 5 === 0`) the state exposes `hazardWarning: { hazardId, onRound }`
  and `startNextRound` emits `HAZARD_WARNING`, so players can prepare (a shield cast in round R lasts through
  R + 1, §14.3). `hazardWarning` is `null` in every other round.
- Hazard damage is absorbed by shields first and can never reduce health below 1.

| Arena             | Hazard id          | Effect                                                                      |
| ----------------- | ------------------ | --------------------------------------------------------------------------- |
| `volcanic_crater` | `eruption`         | 8 damage to both players                                                    |
| `frozen_tundra`   | `blizzard`         | both players Frozen for this round (cannot Dodge)                           |
| `haunted_forest`  | `restless_spirits` | both players Cursed (2 rounds)                                              |
| `storm_temple`    | `lightning_strike` | one player, chosen by the injected RNG (recorded), takes 10 damage          |
| `royal_palace`    | `royal_decree`     | both players gain an 8 shield until the end of the next round (no arena +4) |
| `sunken_shrine`   | `high_tide`        | both players Soaked                                                         |

- Events: `HAZARD_WARNING { hazardId, onRound }` and `HAZARD_TRIGGERED { hazardId, round, effects }`, where
  `effects` is one summary per affected player.

### 16.4 Element combos

- Combos apply to any direct attack of the element (signatures and ultimates included). The bonus is evaluated
  against the target's statuses in the pre-damage snapshot. It is a flat modifier with source `combo`.
  - **Overload:** a Lightning attack against a Burning target deals +5 (2.2.0; was +4) and consumes Burning.
  - **Shatter:** an Ice attack against a Soaked target deals +5 (2.2.0; was +4) and consumes Soaked (Frozen is still applied).
  - **Steam:** a Water attack against a Burning target deals +5 (2.2.0; was +3) and removes the target's Burning (in addition to
    Water Surge's caster cleanse).
- Since 2.2.0 Fireball-vs-Frozen (Melt) and Lightning-vs-Soaked (Shock) are combos too, all worth +5 (§17.1); if several apply, all apply.
- Event: `COMBO_TRIGGERED { attacker, target, combo: 'melt' | 'shock' | 'overload' | 'shatter' | 'steam', bonus }`.

### 16.5 Sudden death

- If after the full §2.3 resolution both players are at 0 health and the match is not already in sudden death, the
  match does not end. Both players are set to 1 health, all shields are removed, `state.suddenDeath = true` and
  `SUDDEN_DEATH { round }` is emitted. Play continues with the next round normally.
- In sudden death, if both reach 0 again the player who dealt more health damage this round wins; if that is equal
  the match is a draw. If exactly one reaches 0 the other wins as usual.

### 16.6 Turn timer (server)

- If `options.turnSeconds` is set, the server stores a per-round deadline (persisted, surviving restarts) when a
  round starts.
- At the deadline every player who has not locked is auto-locked with the internal action `hesitate`: 0 mana,
  category `utility`, no effect, no prediction. Clients can never submit it (`validateAction` returns
  `unknown_action`); it is not in the draft pool and never shown as a card. The server builds it with
  `hesitateAction()`.
- The server enforces the deadline with a periodic sweep plus a check on reconnect and snapshot. Exactly-once
  resolution and the existing locking rules still apply.

### 16.7 Version

- `RULES_VERSION = '2.1.0'` (now `'2.2.0'`, §17). Older states normalise with no hazard warning and no sudden death.

### 16.8 Clarifications

1. **Hazard timing and duration.** Hazards are applied after the round event, in this order of events:
   `ROUND_STARTED`, `ROUND_EVENT`, `EVENT_EFFECT*`, `HAZARD_TRIGGERED`, `HAZARD_WARNING`. Statuses applied by a
   hazard have `appliedRound = R`: Frozen and Soaked last through round R only (`expiresAfterRound = R`), Cursed
   through R + 1. Their `sourcePlayer` is the affected player. Hazard statuses replace an existing status of the
   same id, keeping the later expiry. Royal Decree's shield expires after round R + 1, is subject to the 30
   shield cap and ignores the arena shield bonus.
2. **Hazard stats.** Hazard damage adds to `damageReceived` and `shieldAbsorbed` of the victim but not to anyone's
   `damageDealt`, and gives no ultimate charge. The Lightning Strike target costs one RNG draw `nextInt(2)` drawn
   after any round-event draws. Hazards in a non-resolving flow never end a match (health floor 1).
3. **Warning round.** The warning is emitted in every round R with `(R + 1) % 5 === 0`, including when the arena
   has a hazard only; it is not emitted for `moonlit_plains`. `hazardWarning.onRound` is always R + 1.
4. **Combos and damage floor.** Combo bonuses are added to the flat modifier total (so a negative arena modifier
   can offset them) before the 0 floor. `COMBO_TRIGGERED` is emitted immediately before the matching
   `DAMAGE_DEALT`, whenever the attack resolves, even if shields absorb all of it. A cancelled or dodged attack
   triggers no combo. The consumed or removed status emits `STATUS_REMOVED` with reason `consumed`.
5. **Burning removed by a combo.** Because the status is gone, it does not tick at the end of that round.
6. **Sudden death trigger.** Statuses (including Burning), cooldowns, mana and charge are untouched by the sudden
   death reset; only health and shields change. The reset happens at the end of step 12, no `MATCH_ENDED` is
   emitted, and the phase stays `planning` in the same round (the caller continues with `startNextRound`).
7. **Sudden death tie-break.** "Health damage dealt this round" is the same capped health damage used by
   `stats.damageDealt` (direct hits, reflected damage and Burning ticks attributed to their source). Because
   players start sudden death at 1 health, the comparison is usually equal and a draw results.
8. **Loadout validation order.** `not_your_signature` is checked before `not_in_loadout`, which is checked before
   cooldowns, charge and mana. `getActionAvailability` still returns an entry for every public action, with
   `reason: 'not_in_loadout'` for actions outside the hand.
9. **`hesitate` internals.** `hesitate` is a `RoundActionId` but not an `ActionId`: it is not in `ACTION_IDS`,
   `ACTIONS` or any availability list. `resolveRound` (server-only) accepts it with no prediction; it is counted
   in no statistics and appears only in `ACTION_REVEALED`. It counts as category `utility` for prediction and
   Fake Ultimate purposes.
10. **Loadout validation.** `isValidLoadout(characterId, picks)` requires exactly 7 distinct draft-pool actions and
    a known character. `createInitialState` throws `CombatRuleError('invalid_state')` for an invalid loadout or
    invalid options (`mode` not `standard`/`quick`, or `turnSeconds` not `null`/`30`).
11. **Quick mode.** Starting and maximum health are 60, so Unbreakable's 30-health threshold is unchanged. Heals
    clamp at 60. Quick mode doubles only damage-based charge (the divisor becomes 1); the Magical Eclipse
    multiplier still stacks on top.

## 17. Rules version 2.2.0 — uniform combos, Free Read, Overdrive, Savita Billi's slash, awards

Version 2.2.0 extends §16. Where this section conflicts with earlier sections, **this section wins** for 2.2
matches. `RULES_VERSION = '2.2.0'`. `normalizeState` upgrades older states (adds `overdrive: false`, the new stat
counters, and drops any prediction lockout still pending from a 2.1 state). No database column or migration is
needed: awards are computed from the final engine state, which the server already persists.

### 17.1 Uniform +5 combos

- Every element combo is a flat **+5** (`COMBO_BONUS` in `config.ts`; `COMBOS` lists them). All five emit
  `COMBO_TRIGGERED { attacker, target, combo, bonus: 5 }` and consume the required status of the target:

| Combo      | Attack               | Target status | Consumes |
| ---------- | -------------------- | ------------- | -------- |
| `melt`     | Fireball only        | Frozen        | Frozen   |
| `shock`    | any Lightning attack | Soaked        | Soaked   |
| `overload` | any Lightning attack | Burning       | Burning  |
| `shatter`  | any Ice attack       | Soaked        | Soaked   |
| `steam`    | any Water attack     | Burning       | Burning  |

- Fireball's old +25% is gone (no percentage modifiers remain; `DamageModifier` still allows `percent` only so
  old stored events deserialise). Thunder God's old +8 vs Soaked is now the uniform +5. Melt stays Fireball-only
  (Flame Burst and Inferno get none).
- Shock keeps one extra: Sunken Shrine's "+2 larger Soaked bonus" is a separate modifier (source `soaked_bonus`,
  value 2) added when Shock triggers. The old Stormcaller "+2 vs Soaked" no longer exists (Charged Energy replaced
  it in 2.0.0). Passives (Frozen Focus +3 etc.), arena and event bonuses are separate and stack.
- A target that is both Soaked and Burning takes Shock and Overload together from a Lightning attack (+10).
- As before, a combo requires the attack to resolve (not dodged, countered or reflected).

### 17.2 Free Read

- A prediction costs **no extra mana** (`PREDICTION.surcharge = 0`; `MANA_SPENT.predictionSurcharge` is always 0).
- Correct guess: **+1 mana** (cap 10, step 8) and **+10 ultimate charge** (step 11; Magical Eclipse still doubles
  it). `stats.correctGuesses` increases.
- Wrong or foiled guess: nothing is lost and there is **no lockout** (`PREDICTION.lockoutRounds = 0`;
  `predictionReadyOnRound` stays unchanged, so prediction is available every round). `PREDICTION_RESOLVED` is
  still emitted with the `correct` flag (and `foiledByDecoy`).
- Decoy Spell still makes any guess fail, even a right one, and still grants its 8 shield (step 4). Its text says
  so. A Decoy is therefore only worth playing when you expect a guess, since guessing is free.

### 17.3 Overdrive

- At the start of each round (`startNextRound`), after the base +2 regeneration, a player whose health is at most
  `floor(maxHealth × 0.25)` (25 standard, 15 quick; `OVERDRIVE` in `config.ts`) gains **+1 extra mana** (cap 10).
- The player is flagged `overdrive: true` in the public player state (and `CombatantView.overdrive`) for that
  round; the flag is recomputed at every round start (false otherwise).
- Event: `OVERDRIVE { player, manaGained, manaAfter, round }` is emitted once per triggering player each round,
  even when the cap leaves `manaGained` at 0. `stats.overdriveRounds` increases.
- Ordering: `ROUND_STARTED` (base regen only), `OVERDRIVE`, then the round event (`ROUND_EVENT`, Mana Storm's
  `EVENT_EFFECT`), then the hazard. Overdrive is judged on the health at the start of the round, before the hazard
  or Healing Spring of that round. Mana Storm applies after Overdrive and is capped at 10 like any gain.

### 17.4 Savita Billi's slash

- The player-facing name is **Savita Billi** (stable ID `billi_summon`; the phrase `bbby billi dila do` is
  unchanged). Cost 3 mana, cooldown 4.
- It is now a **direct attack on the opponent** dealing **8** damage (`BILLI_SLASH_DAMAGE`): counterable,
  dodgeable (Shadow Feint rules do not apply), reflectable (Spell Reflection returns 50% = 4, through shields).
  Element `none`: no arena or surge bonus, no status. Billi Guard and shields mitigate it like any attack.
- The boon is unchanged and **always applies, even when the slash is dodged, countered or reflected**: one random
  outcome of heal 8 / shield 10 for 2 rounds / Billi Guard (reduce the opponent's next direct attack by 6).
- Category stays `utility` for prediction: a guess of `attack` against Savita Billi is wrong. (It still does not
  count as a defence for Fake Ultimate.)
- Randomness: still exactly one `nextInt(3)` draw per summon in step 4, in player order, regardless of the slash
  outcome (draw order is unchanged from 2.1).
- Event: `BILLI_SUMMONED { player, outcome, baseDamage: 8, slash: 'landed' | 'dodged' | 'countered' |
'reflected', slashLanded, totalDamage }` stays at its step-4 position; the slash fields are final (they describe
  the attack's fate). On `landed`, a normal `DAMAGE_DEALT` (actionId `billi_summon`) follows. Events stored by older
  matches lack the slash fields.
- Interactions: a Counterspell aimed at Savita Billi now succeeds (the boon is kept). Dodge is no longer wasted
  against it. Elusive Presence refunds and Rising Flames-style passives are unaffected (no element).

### 17.5 Per-match stats and awards

- `PlayerState.stats` gains: `damageBlocked` (shield absorption incl. Burning ticks and hazards, plus the full
  would-be damage of attacks avoided by the defender's Dodge, Counterspell or Spell Reflection), `damageReflected`
  (health damage dealt back by Spell Reflection), `correctGuesses`, `billiSummons`, `billiHealing`,
  `defenceActionsPlayed` (public category `defence`), `minHealthReached` (starts at max health) and
  `overdriveRounds`. `manaStolen` and `damageDealt` already existed.
- `computeAwards(stats, outcome)` (`@golu/shared`) returns 0-3 awards `{ id, title, subtitle, slot, value }`. Only
  awards that actually happened are given: the winner must be **strictly** ahead and above zero; ties give none.
  - `biggest_scam` "Biggest Scam": highest `damageBlocked + damageReflected + manaStolen`.
  - `brain_read` "Brain Read": most `correctGuesses`.
  - `savitas_favorite` "Savita Billi's Favorite": most `billiSummons`.
  - `zero_chill` "Zero Chill": strictly most `damageDealt` AND strictly fewest `defenceActionsPlayed`.
  - `clutch_survivor` "Clutch Survivor": the winner's `minHealthReached <= 15`, or the winner had
    `overdriveRounds > 0`. Never for a loser or a draw.
  - More than three: kept in the order clutch_survivor, brain_read, biggest_scam, savitas_favorite, zero_chill.
- The server adds `awards` and `matchStats` to the match view and `awards` plus per-player `stats` to match
  summaries and details (computed from the persisted final state; nothing new is stored).

### 17.6 Damage preview helper

- `previewAttack(state, playerIndex, actionId)` (`@golu/combat-engine`) is a pure function over public state
  (opponent statuses, arena, round event, the player's own passive progress, the target's public Billi Guard). It
  returns the effective damage of a lone, unmitigated hit plus a breakdown (`combo`, `comboLabel`, `comboBonus`,
  `arenaBonus`, `eventBonus`, `passiveBonus`, `guardReduction`, `consumes`) or `null` for actions that do not
  target the opponent. It shares one code path (`computeHit`) with `resolveRound`, and tests assert exact parity.
  Shields, Dodge, Counterspell and Reflection are intentionally not modelled.
