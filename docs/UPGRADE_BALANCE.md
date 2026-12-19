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

## Simulation results (rules 2.0.0, historical)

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

## 16. Rules 2.1.0 numbers

All values are in `packages/combat-engine/src/config.ts` (`MODES`, `COMBOS`) and `arenas.ts` (`HAZARD_CONFIG`,
`HAZARDS`). See `docs/COMBAT_RULES.md` §16.

| Value                                  | Number                                  |
| -------------------------------------- | --------------------------------------- |
| Quick mode max / start health          | 60                                      |
| Quick mode start mana                  | 6                                       |
| Quick mode charge divisor (standard 2) | 1 (charge from damage doubled)          |
| Turn timer option                      | null or 30 seconds                      |
| Draft picks                            | exactly 7 of 14; hand = 10 actions      |
| Hazard cadence                         | every round divisible by 5              |
| Eruption damage (both)                 | 8                                       |
| Lightning Strike damage (one, via RNG) | 10                                      |
| Royal Decree shield (both)             | 8, until end of next round              |
| Blizzard / High Tide                   | Frozen / Soaked, this round only        |
| Restless Spirits                       | Cursed, 2 rounds                        |
| Overload (Lightning vs Burning)        | +4, consumes Burning                    |
| Shatter (Ice vs Soaked)                | +4, consumes Soaked                     |
| Steam (Water vs Burning)               | +3, removes Burning                     |
| Sudden death                           | both reset to 1 health, shields removed |

### 2.1 tuning (config numbers only)

The first 2.1 runs (hazards, combos, sudden death, drafted spellbooks) failed the pairing target in both modes
(worst Stormcaller vs Earth Guardian 34.8% standard and 30.6% quick; quick arena shift 10.9 points). Only config values
were changed. These values override the 2.0 tuning table above and `COMBAT_RULES.md` §15.9:

| Value                        | 2.0 | 2.1 |
| ---------------------------- | --- | --- |
| Flame Burst damage           | 20  | 19  |
| Chain Spark damage           | 20  | 22  |
| Charged Energy full bonus    | 6   | 8   |
| Mountain Guard shield        | 20  | 14  |
| Lallu Defence shield         | 25  | 20  |
| Titan's Bulwark shield       | 26  | 20  |
| Titan's Bulwark heal         | 10  | 6   |
| Unbreakable emergency shield | 6   | 4   |

Unchanged: Unbreakable Stone Wall shield (18), all hazard, combo, quick-mode and sudden-death numbers.

## 16. Simulation results (rules 2.1.0)

**These are heuristic bots, not human players.** They show that no pairing or arena is lopsided under three simple bot
styles; they do not predict human play.

- Command: `npm run simulate -w @golu/combat-engine -- --matches 400` (standard and quick are reported separately;
  `--mode standard|quick|both` selects, default both). About 60 seconds for both modes. Seed `golu-v21`; identical
  arguments give identical output.
- Scale per mode: 36 ordered pairings x 6 arenas x 400 matches = 86,400 matches.
- Spellbooks: matches alternate in blocks of 9 between each character's `DEFAULT_SPELLBOOKS` preset and a deterministic
  style-biased draft (greedy takes the highest damage cards, defensive shields, dodge, counter and reflect, predictor
  the tricks). Both seats use the same kind in a match.
- Sudden death: when a bot is in sudden death it mixes attacks (40%), counterspell or reflection (30%) and safe
  defence (30%) so the 1-health mind game is not forced to a tie by the bot. Without this the draw rate was about 44%
  standard and 53% quick.
- Draw rate: 2.0 was 51%. Now 32.7% standard and 36.2% quick. Draws fall substantially but are far from zero:
  both players at 1 health who both attack still draw by rule (equal damage dealt), and matches that reach the
  40-round cap with equal health also draw. Round-cap matches: 4,190 standard and 1,566 quick.
- Targets: all three pass in both modes (below). Standard median 8 rounds, quick median 6.

```text
Golu Duel balance simulation (rules 2.1.0, mode=standard, heuristic bots, not human players)
seed="golu-v21" matchesPerOrderedPairPerArena=400 arenas=6 total=86400 roundCap=40
spellbooks: first 9 of every 18 matches use the default presets, the next 9 use deterministic style-biased drafts of 7 pool actions
bot styles: greedy, defensive, predictor (all 9 ordered style pairs cycled deterministically)

Win rate per character, averaged over all opponents and arenas (seat-neutral):
  pyromancer      56.6%
  frost_witch     48.4%
  stormcaller     45.7%
  necromancer     48.5%
  earth_guardian  51.3%
  shadow_mage     49.5%

Win rate per pairing (row character vs column character), seat-neutral, all arenas:
                  pyromance frost_wit stormcall necromanc earth_gua shadow_ma
  pyromancer              -     56.5%     58.9%     56.2%     54.2%     57.2%
  frost_witch         43.5%         -     51.7%     48.7%     48.3%     49.5%
  stormcaller         41.1%     48.3%         -     48.1%     45.6%     45.5%
  necromancer         43.8%     51.3%     51.9%         -     47.1%     48.4%
  earth_guardian      45.8%     51.7%     54.4%     52.9%         -     51.9%
  shadow_mage         42.8%     50.5%     54.5%     51.6%     48.1%         -

Per unordered pairing: aggregate rate for the first character, and largest arena shift:
  pyromancer vs frost_witch: 56.5%  maxArenaShift=2.9pp (volcanic_crater)
  pyromancer vs stormcaller: 58.9%  maxArenaShift=3.4pp (storm_temple)
  pyromancer vs necromancer: 56.2%  maxArenaShift=2.6pp (volcanic_crater)
  pyromancer vs earth_guardian: 54.2%  maxArenaShift=5.8pp (royal_palace)
  pyromancer vs shadow_mage: 57.2%  maxArenaShift=3.6pp (storm_temple)
  frost_witch vs stormcaller: 51.7%  maxArenaShift=4.6pp (royal_palace)
  frost_witch vs necromancer: 48.7%  maxArenaShift=2.5pp (sunken_shrine)
  frost_witch vs earth_guardian: 48.3%  maxArenaShift=4.0pp (volcanic_crater)
  frost_witch vs shadow_mage: 49.5%  maxArenaShift=6.5pp (frozen_tundra)
  stormcaller vs necromancer: 48.1%  maxArenaShift=2.5pp (sunken_shrine)
  stormcaller vs earth_guardian: 45.6%  maxArenaShift=3.5pp (royal_palace)
  stormcaller vs shadow_mage: 45.5%  maxArenaShift=2.8pp (volcanic_crater)
  necromancer vs earth_guardian: 47.1%  maxArenaShift=3.2pp (volcanic_crater)
  necromancer vs shadow_mage: 48.4%  maxArenaShift=2.4pp (storm_temple)
  earth_guardian vs shadow_mage: 51.9%  maxArenaShift=3.6pp (frozen_tundra)

Per pairing and arena (first character win rate):
  pairing                        volcanic_ frozen_tu haunted_f storm_tem royal_pal sunken_sh
  pyromancer v frost_witch           53.6%     56.8%     57.7%     55.4%     56.9%     58.4%
  pyromancer v stormcaller           59.1%     61.3%     58.2%     55.5%     61.8%     57.7%
  pyromancer v necromancer           53.6%     55.1%     55.4%     56.8%     58.1%     58.2%
  pyromancer v earth_guardian        55.9%     50.2%     55.3%     55.7%     48.4%     59.7%
  pyromancer v shadow_mage           58.1%     60.4%     58.2%     53.7%     57.4%     55.7%
  frost_witch v stormcaller          52.9%     51.0%     50.2%     48.9%     56.3%     50.9%
  frost_witch v necromancer          48.7%     49.4%     47.6%     46.4%     49.1%     51.2%
  frost_witch v earth_guardian       52.3%     49.2%     44.3%     47.8%     50.1%     46.0%
  frost_witch v shadow_mage          51.2%     56.1%     47.3%     46.1%     49.5%     47.1%
  stormcaller v necromancer          45.6%     48.4%     45.9%     50.0%     47.9%     50.6%
  stormcaller v earth_guardian       48.2%     43.6%     43.0%     48.2%     42.1%     48.6%
  stormcaller v shadow_mage          42.6%     47.7%     46.4%     47.3%     42.7%     46.1%
  necromancer v earth_guardian       50.2%     46.0%     47.3%     48.1%     45.9%     45.1%
  necromancer v shadow_mage          50.6%     48.8%     49.9%     46.0%     48.4%     46.9%
  earth_guardian v shadow_mage       48.6%     55.4%     51.9%     50.5%     52.8%     51.9%

Per arena (mean and median rounds, capped matches):
  volcanic_crater  mean=8.84 median=7 capped=15
  frozen_tundra    mean=12.18 median=8 capped=348
  haunted_forest   mean=13.46 median=8 capped=1087
  storm_temple     mean=11.08 median=8 capped=147
  royal_palace     mean=15.05 median=10 capped=1555
  sunken_shrine    mean=13.27 median=8 capped=1038

Match length: mean=12.31 median=8 min=4 max=40 capped(40)=4190 draws=28230 (32.7%)
Sudden death: entered in 48022 of 86400 matches (55.6%); of those, draws 28190 (58.7%), decisive 19832
Draw rate by spellbook: default 31.3% (43632 matches), biased 34.1% (42768 matches); median rounds default 8, biased 8
Hazards triggered: blizzard=30447 eruption=21084 high_tide=33707 lightning_strike=27640 restless_spirits=34199 royal_decree=38084
Combos triggered: overload=83371 shatter=2549 steam=17452 (1.20 per match, total bonus 396036)
Ultimates: 58871 uses in 86400 matches (0.68 per match); 45.6% of matches had at least one
Prediction: 202215 attempts (2.34 per match), hit rate 43.6%, foiled by Decoy 0.3% (surcharge 1 mana)
Round events fired (event rounds 326706 of 1063593 rounds):
  chaos_round      65875 (20.2% of event rounds)
  elemental_surge  65292 (20.0% of event rounds)
  healing_spring   65321 (20.0% of event rounds)
  magical_eclipse  65085 (19.9% of event rounds)
  mana_storm       65133 (19.9% of event rounds)
Action pick rates (share of all actions taken):
  fireball           42.75%
  water_surge        3.04%
  ice_shard          5.13%
  lightning_bolt     10.50%
  shadow_drain       0.38%
  stone_wall         4.83%
  dodge              16.37%
  counterspell       6.01%
  flame_burst        1.01%
  frost_prison       0.10%
  chain_spark        1.13%
  soul_siphon        0.50%
  mountain_guard     0.11%
  shadow_curse       0.04%
  lallu_defence      2.39%
  billi_summon       0.01%
  khushi_steal       0.82%
  banka_yadav        1.81%
  decoy_spell        0.33%
  fake_ultimate      0.00%
  spell_reflection   1.76%
  inferno            0.18%
  absolute_zero      0.14%
  thunder_god        0.18%
  deaths_embrace     0.17%
  titans_bulwark     0.12%
  shadow_feint       0.15%

TARGET pairing within 60/40 (aggregated over arenas): PASS (worst pyromancer vs stormcaller = 58.9%)
TARGET arena shift <= 10pp: PASS (worst frost_witch vs shadow_mage in frozen_tundra = 6.5pp)
TARGET median length 7-12 rounds: PASS (median 8, mean 12.31)

=====

Golu Duel balance simulation (rules 2.1.0, mode=quick, heuristic bots, not human players)
seed="golu-v21" matchesPerOrderedPairPerArena=400 arenas=6 total=86400 roundCap=40
spellbooks: first 9 of every 18 matches use the default presets, the next 9 use deterministic style-biased drafts of 7 pool actions
bot styles: greedy, defensive, predictor (all 9 ordered style pairs cycled deterministically)

Win rate per character, averaged over all opponents and arenas (seat-neutral):
  pyromancer      53.4%
  frost_witch     46.8%
  stormcaller     47.6%
  necromancer     49.4%
  earth_guardian  55.3%
  shadow_mage     47.6%

Win rate per pairing (row character vs column character), seat-neutral, all arenas:
                  pyromance frost_wit stormcall necromanc earth_gua shadow_ma
  pyromancer              -     55.7%     54.0%     53.5%     48.4%     55.2%
  frost_witch         44.3%         -     49.8%     47.3%     43.4%     49.1%
  stormcaller         46.0%     50.2%         -     48.1%     44.8%     48.9%
  necromancer         46.5%     52.7%     51.9%         -     44.3%     51.7%
  earth_guardian      51.6%     56.6%     55.2%     55.7%         -     57.2%
  shadow_mage         44.8%     50.9%     51.1%     48.3%     42.8%         -

Per unordered pairing: aggregate rate for the first character, and largest arena shift:
  pyromancer vs frost_witch: 55.7%  maxArenaShift=2.3pp (sunken_shrine)
  pyromancer vs stormcaller: 54.0%  maxArenaShift=4.1pp (storm_temple)
  pyromancer vs necromancer: 53.5%  maxArenaShift=2.8pp (haunted_forest)
  pyromancer vs earth_guardian: 48.4%  maxArenaShift=7.3pp (volcanic_crater)
  pyromancer vs shadow_mage: 55.2%  maxArenaShift=3.9pp (storm_temple)
  frost_witch vs stormcaller: 49.8%  maxArenaShift=4.0pp (storm_temple)
  frost_witch vs necromancer: 47.3%  maxArenaShift=3.3pp (haunted_forest)
  frost_witch vs earth_guardian: 43.4%  maxArenaShift=6.1pp (volcanic_crater)
  frost_witch vs shadow_mage: 49.1%  maxArenaShift=3.7pp (storm_temple)
  stormcaller vs necromancer: 48.1%  maxArenaShift=5.7pp (storm_temple)
  stormcaller vs earth_guardian: 44.8%  maxArenaShift=7.8pp (royal_palace)
  stormcaller vs shadow_mage: 48.9%  maxArenaShift=1.4pp (sunken_shrine)
  necromancer vs earth_guardian: 44.3%  maxArenaShift=9.0pp (volcanic_crater)
  necromancer vs shadow_mage: 51.7%  maxArenaShift=3.6pp (haunted_forest)
  earth_guardian vs shadow_mage: 57.2%  maxArenaShift=7.7pp (volcanic_crater)

Per pairing and arena (first character win rate):
  pairing                        volcanic_ frozen_tu haunted_f storm_tem royal_pal sunken_sh
  pyromancer v frost_witch           55.0%     55.4%     54.4%     56.4%     55.1%     58.1%
  pyromancer v stormcaller           55.6%     54.3%     56.7%     49.9%     55.4%     52.1%
  pyromancer v necromancer           53.5%     54.1%     50.7%     53.1%     55.1%     54.5%
  pyromancer v earth_guardian        55.6%     43.7%     50.1%     51.5%     41.3%     48.1%
  pyromancer v shadow_mage           56.7%     54.2%     55.9%     51.2%     54.9%     58.1%
  frost_witch v stormcaller          53.2%     50.7%     50.7%     45.8%     49.4%     49.0%
  frost_witch v necromancer          45.4%     49.6%     43.9%     47.0%     49.8%     47.9%
  frost_witch v earth_guardian       49.5%     47.6%     39.4%     39.3%     41.0%     43.4%
  frost_witch v shadow_mage          52.1%     48.6%     48.2%     45.4%     48.7%     51.6%
  stormcaller v necromancer          43.6%     48.9%     44.0%     53.8%     50.1%     48.0%
  stormcaller v earth_guardian       50.0%     41.4%     46.1%     48.3%     36.9%     45.9%
  stormcaller v shadow_mage          48.7%     49.9%     48.6%     48.2%     47.6%     50.2%
  necromancer v earth_guardian       53.3%     45.7%     43.1%     41.3%     43.2%     39.3%
  necromancer v shadow_mage          54.4%     49.8%     55.3%     49.2%     49.7%     51.9%
  earth_guardian v shadow_mage       49.4%     58.9%     58.5%     54.6%     62.8%     58.7%

Per arena (mean and median rounds, capped matches):
  volcanic_crater  mean=6.19 median=5 capped=0
  frozen_tundra    mean=8.85 median=6 capped=86
  haunted_forest   mean=8.82 median=5 capped=388
  storm_temple     mean=7.04 median=5 capped=32
  royal_palace     mean=10.34 median=7 capped=734
  sunken_shrine    mean=8.71 median=6 capped=326

Match length: mean=8.32 median=6 min=3 max=40 capped(40)=1566 draws=31246 (36.2%)
Sudden death: entered in 57517 of 86400 matches (66.6%); of those, draws 31229 (54.3%), decisive 26288
Draw rate by spellbook: default 33.8% (43632 matches), biased 38.6% (42768 matches); median rounds default 6, biased 5
Hazards triggered: blizzard=20966 eruption=11243 high_tide=19881 lightning_strike=14804 restless_spirits=20198 royal_decree=23778
Combos triggered: overload=52866 shatter=1276 steam=6539 (0.70 per match, total bonus 236185)
Ultimates: 100169 uses in 86400 matches (1.16 per match); 69.3% of matches had at least one
Prediction: 154811 attempts (1.79 per match), hit rate 37.1%, foiled by Decoy 0.2% (surcharge 1 mana)
Round events fired (event rounds 209558 of 719210 rounds):
  chaos_round      41906 (20.0% of event rounds)
  elemental_surge  42128 (20.1% of event rounds)
  healing_spring   41988 (20.0% of event rounds)
  magical_eclipse  42067 (20.1% of event rounds)
  mana_storm       41469 (19.8% of event rounds)
Action pick rates (share of all actions taken):
  fireball           35.64%
  water_surge        2.38%
  ice_shard          4.26%
  lightning_bolt     11.89%
  shadow_drain       0.34%
  stone_wall         5.45%
  dodge              14.71%
  counterspell       8.31%
  flame_burst        1.47%
  frost_prison       0.10%
  chain_spark        1.81%
  soul_siphon        0.85%
  mountain_guard     0.24%
  shadow_curse       0.05%
  lallu_defence      2.49%
  billi_summon       0.01%
  khushi_steal       0.63%
  banka_yadav        4.43%
  decoy_spell        0.24%
  fake_ultimate      0.00%
  spell_reflection   2.16%
  inferno            0.49%
  absolute_zero      0.36%
  thunder_god        0.47%
  deaths_embrace     0.47%
  titans_bulwark     0.35%
  shadow_feint       0.40%

TARGET pairing within 60/40 (aggregated over arenas): PASS (worst earth_guardian vs shadow_mage = 57.2%)
TARGET arena shift <= 10pp: PASS (worst necromancer vs earth_guardian in volcanic_crater = 9.0pp)
TARGET median length 4-9 rounds: PASS (median 6, mean 8.32)
```
