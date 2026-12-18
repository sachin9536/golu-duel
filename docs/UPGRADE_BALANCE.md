# Golu Duel — Balance Reference (rules 2.0.0)

The normative rules are in `COMBAT_RULES.md` §15. This page explains _why_ the numbers are what they are
and records the results of the balance simulation.

## Design targets

- A typical match lasts 7–12 rounds.
- No single action is dominant. Every choice can be answered by another choice: attack beats utility,
  defence beats attack, and prediction or bluff punishes predictable defence.
- Signatures and ultimates are worth roughly 1.3–1.8 times a basic spell's mana value.
- Under the heuristic simulator, no character pairing exceeds a 60/40 win rate. No arena shifts a pairing
  by more than 10 percentage points.

## Ultimate equivalence (100 charge)

| Ultimate           | Raw value                                     | Notes                                                               |
| ------------------ | --------------------------------------------- | ------------------------------------------------------------------- |
| Banka Yadav Attack | 36 dmg                                        | Can be dodged, cannot be countered. This is the universal baseline. |
| Inferno            | 28 + 6 Burning = 34                           | Builds Heat                                                         |
| Absolute Zero      | 22 + Frozen (lasts 2 rounds with the passive) | Blocks Dodge; sets up Frozen Focus (+3)                             |
| Thunder God        | 30, or 38 vs Soaked                           | Needs a Soaked setup to beat Banka                                  |
| Death's Embrace    | 24 dmg + 12 heal = 36 swing                   | Heal halved if the Necromancer is Cursed                            |
| Titan's Bulwark    | 26 shield + 10 heal                           | Defensive. Strong when timed against an expected Banka.             |
| Shadow Feint       | 24, cannot be dodged, + Cursed                | Lower damage in exchange for certainty                              |

## Passives: v1 compared with v2

| Character      | v1                     | v2                                                     | Peak bonus       | Counterplay                          |
| -------------- | ---------------------- | ------------------------------------------------------ | ---------------- | ------------------------------------ |
| Pyromancer     | Fireball +2            | Heat 0–2, +1 per stack on Fire                         | +2/hit           | Landing an Ice hit removes all Heat  |
| Frost Witch    | Frozen +1 round        | Frozen +1 round; Ice +3 vs Frozen                      | +3/hit           | Fireball removes Frozen              |
| Stormcaller    | Lightning +2 vs Soaked | Charge 0–3; +6 burst at 3                              | +6 every 4th hit | Dodge or counter the build-up hits   |
| Necromancer    | Shadow Drain heal 7    | Souls 0–3, +1 heal per Soul                            | +3 heal          | Cursed; shields reduce hits below 10 |
| Earth Guardian | Stone Wall 20          | Stone Wall 18; one emergency 6 shield at 30 HP or less | 6 shield once    | Burst through it in one round        |
| Shadow Mage    | First Dodge refunds 1  | Every Dodge refunds 1; Elusive +4 next round           | +4               | Don't attack into an expected Dodge  |

## Arenas

Each arena adds about +3 per hit for one element. The bonus applies to both players, and every character
owns at least one shared spell of that element, so an arena shifts playstyle rather than a player's
odds. Royal Palace (+4 per shield) slows matches down and favours defensive play.

## Round events

Events arrive every 3 rounds and last one round. Their value is about ±6 HP-equivalent per player:

- **Mana Storm:** +2 mana each.
- **Healing Spring:** 6 HP each.
- **Eclipse:** charge doubled, which brings ultimates forward.
- **Surge:** +4 for one element.
- **Chaos:** costs −1.

All events are symmetric, so they do not decide matches on their own. They create a "swing window" that
both players can see coming.

## Prediction economics

- A correct guess costs 1 mana and pays 2 mana and 10 charge, for a net of +1 mana and +10 charge.
- A wrong guess loses 1 mana and blocks prediction next round.
- Guessing blindly at random (a 25% hit rate) has a negative expected value. Prediction only pays when it
  reads a predictable opponent, which is the intended skill expression.
- Decoy Spell (1 mana) counters habitual predictors. Fake Ultimate (1 mana, needs 100 charge) punishes an
  opponent who always defends when they see full charge.

## Simulation results

**These are heuristic bots, not human players.** The numbers show that no pairing or arena is lopsided under
three simple bot styles. They say nothing about how humans will play, and they cannot prove the game is
fun or fair.

- Command: `npm run simulate -w @golu/combat-engine -- --matches 400`
  (same as `node --conditions=@golu/source --import tsx packages/combat-engine/scripts/simulate.ts --matches 400`).
- Scale: 36 ordered pairings x 6 arenas (`ARENA_POOL`) x 400 matches = 86,400 matches. About 30 seconds.
- Seed set: the output below is seed `golu-v2` (the default). Seeds `golu-v2-b` and `golu-v2-c` were also run with
  the same settings and agree: worst pairing 41.5% and 40.8%, worst arena shift 7.0 and 5.4 points, median length 8 and 9.
  Re-running with the same seed gives identical output.
- Bots: greedy-damage, defensive and predicting/bluffing. The 9 ordered style pairs are cycled by match index, so every
  character and seat sees every style combination equally. Bots see the full public state, score actions with simple
  value heuristics plus noise, and the predictor attaches a prediction in 60% of rounds from the opponent category history.
  Bots use separate seeded random sources; the engine gets its own.
- Flow per match: `createInitialState` with the arena, then validate, `resolveRound`, `startNextRound`, until the match
  finishes or round 40. A match that hits round 40 is scored by remaining health (equal health is a draw).
- Win rates are seat-neutral: the ordered (A,B) and (B,A) results are combined. Draws count as half a win.
  An "arena shift" is the largest difference between a pairing's win rate in one arena and its all-arena rate.

### Targets

| Target                                           | Result                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------ |
| No pairing beyond 60/40, aggregated over arenas  | PASS: worst is Stormcaller vs Earth Guardian at 40.7%                    |
| No arena shifts a pairing by more than 10 points | PASS: worst is Pyromancer vs Earth Guardian in Royal Palace, 5.7 points  |
| Typical length 7-12 rounds                       | PASS on the median (8). The mean (12.65) is pulled up by capped matches. |

### Known weaknesses the simulator shows

- **About 51% of matches end in a draw**, almost all of them a double knockout in the same round. Simultaneous
  resolution plus symmetric damage races makes mutual lethal rounds common for bots that attack until the end.
  Humans may avoid this more often, but it deserves a decision before release (for example a tie-break rule). It is
  not tuned here because it is outside the three targets and would change the rules, not just numbers.
- About 5% of matches reach the 40-round cap. These are stalls between two shielding bots.
- Earth Guardian (56.4%) and Pyromancer (53.6%) remain the strongest characters, Stormcaller (45.6%) the weakest.
  All are inside the target band, but only just for Earth Guardian.
- Bots hardly use Billi Summon, Shadow Curse, Frost Prison or the Decoy and Fake Ultimate bluffs. Their prediction
  hit rate and bluff numbers describe the bots, not humans.

### Full output (seed golu-v2)

```text
Golu Duel balance simulation (rules 2.0.0, heuristic bots, not human players)
seed="golu-v2" matchesPerOrderedPairPerArena=400 arenas=6 total=86400 roundCap=40
bot styles: greedy, defensive, predictor (all 9 ordered style pairs cycled deterministically)

Win rate per character, averaged over all opponents and arenas (seat-neutral):
  pyromancer      53.6%
  frost_witch     46.6%
  stormcaller     45.6%
  necromancer     48.2%
  earth_guardian  56.4%
  shadow_mage     49.6%

Win rate per pairing (row character vs column character), seat-neutral, all arenas:
                  pyromance frost_wit stormcall necromanc earth_gua shadow_ma
  pyromancer              -     55.5%     56.3%     54.8%     48.3%     52.9%
  frost_witch         44.5%         -     50.7%     48.2%     41.4%     48.2%
  stormcaller         43.7%     49.3%         -     47.7%     40.7%     46.8%
  necromancer         45.3%     51.8%     52.3%         -     43.2%     48.4%
  earth_guardian      51.7%     58.6%     59.3%     56.8%         -     55.7%
  shadow_mage         47.1%     51.8%     53.2%     51.6%     44.3%         -

Per unordered pairing: aggregate rate for the first character, and largest arena shift:
  pyromancer vs frost_witch: 55.5%  maxArenaShift=1.9pp (royal_palace)
  pyromancer vs stormcaller: 56.3%  maxArenaShift=2.9pp (volcanic_crater)
  pyromancer vs necromancer: 54.8%  maxArenaShift=3.5pp (storm_temple)
  pyromancer vs earth_guardian: 48.3%  maxArenaShift=5.7pp (royal_palace)
  pyromancer vs shadow_mage: 52.9%  maxArenaShift=3.0pp (storm_temple)
  frost_witch vs stormcaller: 50.7%  maxArenaShift=1.4pp (haunted_forest)
  frost_witch vs necromancer: 48.2%  maxArenaShift=1.9pp (sunken_shrine)
  frost_witch vs earth_guardian: 41.4%  maxArenaShift=4.2pp (volcanic_crater)
  frost_witch vs shadow_mage: 48.2%  maxArenaShift=1.6pp (frozen_tundra)
  stormcaller vs necromancer: 47.7%  maxArenaShift=0.7pp (storm_temple)
  stormcaller vs earth_guardian: 40.7%  maxArenaShift=2.6pp (volcanic_crater)
  stormcaller vs shadow_mage: 46.8%  maxArenaShift=3.4pp (storm_temple)
  necromancer vs earth_guardian: 43.2%  maxArenaShift=3.3pp (volcanic_crater)
  necromancer vs shadow_mage: 48.4%  maxArenaShift=1.7pp (volcanic_crater)
  earth_guardian vs shadow_mage: 55.7%  maxArenaShift=2.8pp (royal_palace)

Per pairing and arena (first character win rate):
  pairing                        volcanic_ frozen_tu haunted_f storm_tem royal_pal sunken_sh
  pyromancer v frost_witch           56.1%     55.9%     56.4%     55.5%     53.6%     55.4%
  pyromancer v stormcaller           59.2%     56.4%     56.8%     54.4%     55.6%     55.7%
  pyromancer v necromancer           57.0%     52.8%     57.1%     51.2%     53.3%     57.1%
  pyromancer v earth_guardian        53.1%     46.9%     49.4%     49.9%     42.7%     48.1%
  pyromancer v shadow_mage           54.7%     51.1%     54.1%     49.9%     53.5%     54.1%
  frost_witch v stormcaller          49.7%     51.6%     52.1%     51.0%     49.8%     50.2%
  frost_witch v necromancer          47.8%     49.3%     47.4%     48.3%     46.4%     50.1%
  frost_witch v earth_guardian       45.6%     41.2%     41.9%     41.7%     37.8%     40.4%
  frost_witch v shadow_mage          49.4%     46.6%     48.5%     47.6%     48.1%     48.8%
  stormcaller v necromancer          47.4%     47.9%     47.4%     48.4%     47.9%     47.3%
  stormcaller v earth_guardian       43.3%     39.3%     40.7%     42.8%     38.4%     39.6%
  stormcaller v shadow_mage          49.4%     46.1%     47.1%     43.4%     48.0%     46.7%
  necromancer v earth_guardian       46.4%     42.1%     44.6%     41.9%     42.4%     41.7%
  necromancer v shadow_mage          50.1%     48.9%     47.9%     46.9%     48.5%     48.2%
  earth_guardian v shadow_mage       54.5%     55.4%     55.4%     53.9%     58.5%     56.7%

Per arena (mean and median rounds, capped matches):
  volcanic_crater  mean=11.22 median=7 capped=449
  frozen_tundra    mean=13.54 median=9 capped=790
  haunted_forest   mean=12.99 median=9 capped=795
  storm_temple     mean=12.75 median=8 capped=764
  royal_palace     mean=12.42 median=9 capped=778
  sunken_shrine    mean=12.97 median=9 capped=800

Match length: mean=12.65 median=8 min=4 max=40 capped(40)=4376 draws=44439 (51.4%)
Ultimates: 47572 uses in 86400 matches (0.55 per match); 37.6% of matches had at least one
Prediction: 204334 attempts (2.36 per match), hit rate 43.8%, foiled by Decoy 0.9% (surcharge 1 mana)
Round events fired (event rounds 333406 of 1092765 rounds):
  chaos_round      66641 (20.0% of event rounds)
  elemental_surge  66459 (19.9% of event rounds)
  healing_spring   66900 (20.1% of event rounds)
  magical_eclipse  66648 (20.0% of event rounds)
  mana_storm       66758 (20.0% of event rounds)
Action pick rates (share of all actions taken):
  fireball           37.31%
  water_surge        2.75%
  ice_shard          9.34%
  lightning_bolt     13.24%
  shadow_drain       0.31%
  stone_wall         3.99%
  dodge              14.82%
  counterspell       2.12%
  flame_burst        1.07%
  frost_prison       0.02%
  chain_spark        0.43%
  soul_siphon        0.19%
  mountain_guard     0.44%
  shadow_curse       0.00%
  lallu_defence      7.44%
  billi_summon       0.01%
  khushi_steal       0.79%
  banka_yadav        1.45%
  decoy_spell        1.19%
  fake_ultimate      0.01%
  spell_reflection   2.36%
  inferno            0.13%
  absolute_zero      0.09%
  thunder_god        0.14%
  deaths_embrace     0.13%
  titans_bulwark     0.13%
  shadow_feint       0.11%

TARGET pairing within 60/40 (aggregated over arenas): PASS (worst stormcaller vs earth_guardian = 40.7%)
TARGET arena shift <= 10pp: PASS (worst pyromancer vs earth_guardian in royal_palace = 5.7pp)
TARGET median length 7-12 rounds: PASS (median 8, mean 12.65)
```

## Tuning history

The first full runs (18, then 100 matches per cell) failed the pairing target: Earth Guardian won about 64% against
every character and Pyromancer about 60%. Only config values were changed, in three small steps:

| Value                          | Before | After |
| ------------------------------ | ------ | ----- |
| Unbreakable: Stone Wall shield | 20     | 18    |
| Unbreakable: emergency shield  | 12     | 6     |
| Mountain Guard shield          | 24     | 20    |
| Titan's Bulwark shield         | 30     | 26    |
| Rising Flames: max Heat        | 3      | 2     |
| Flame Burst damage             | 22     | 20    |
