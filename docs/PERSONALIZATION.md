# Golu Duel — Personalization and Inside-Joke Content

**Document status:** Initial content specification  
**Purpose:** Make Golu Duel feel personal without scattering private phrases or game rules throughout the codebase.

## 1. Content principles

- Preserve the phrases as supplied. Their unusual spelling, repetition or wording may be part of the joke.
- Both players can use the same personalized abilities and taunts.
- A phrase may be an actual combat ability, a contextual dialogue line or a cosmetic taunt. These categories must not be confused.
- Cosmetic taunts never change damage, health, mana, cooldowns or match outcomes.
- Store phrase text, trigger IDs and optional audio asset IDs in configuration/data. Do not hardcode dialogue in UI components.
- The server decides when a gameplay event occurs. The client displays the mapped dialogue, animation and sound.
- Text dialogue is required for v1. Voice clips are optional and must be supplied by the players or properly licensed.

## 2. Required phrase catalogue

### 2.1 `pagal wagal ho kya`

- Category: manual taunt / contextual reaction.
- Display text: `pagal wagal ho kya`
- Suggested trigger: player manually selects the taunt, or a rare contextual line after an unexpected opponent action.
- Gameplay effect: none.
- Presentation: character points at the opponent; short expressive reaction; purple/pink comic impact effect.

### 2.2 `Banka Yadav Attack`

- Category: shared ultimate.
- Display name: `Banka Yadav Attack`
- Gameplay effect: defined in `COMBAT_RULES.md` — 36 damage, costs 100 ultimate charge, can be dodged or absorbed by shield, cannot be counterspelled.
- Presentation: dramatic charge-up, arena lighting shift, strong impact, screen shake where motion is enabled, floating damage number and configured announcer text/audio.
- Both players can equip/use it.

### 2.3 `Lallu Defence Manipulator`

- Category: defensive ability.
- Display name: `Lallu Defence Manipulator`
- Gameplay effect: 20 shield (2.1 tuning) for 2 rounds, 3 mana, 3-round cooldown; respects the overall shield cap of 30.
- Presentation: large protective golden bubble; incoming spells visibly hit the shield; display absorbed damage.
- Optional opponent reaction: `Arey yaar, phir shield?`

### 2.4 `dosto ke sath hu, bahar hu`

- Category: dodge ability / contextual line.
- Display text: `dosto ke sath hu, bahar hu`
- Gameplay effect: uses the standard Dodge rules in `COMBAT_RULES.md`; it is not a second action in addition to Dodge.
- Presentation: character slips through a portal or disappears in magical smoke.

### 2.5 `beheni pagali hai tumhari`

- Category: contextual counter reaction.
- Display text: `beheni pagali hai tumhari`
- Trigger: after the player's Counterspell successfully cancels an eligible incoming action.
- Gameplay effect: dialogue only. Counterspell itself provides the actual combat effect.
- Presentation: character performs a dramatic counter gesture; the incoming spell is visibly disrupted.

### 2.6 `shagun to ladki wala naam hai`

- Category: contextual taunt.
- Display text: `shagun to ladki wala naam hai`
- Trigger: manually selected taunt or a rare, explicitly configured context.
- Gameplay effect: none.
- Presentation: short pink sparkle / theatrical pose. Do not infer or add personal facts about anyone named in the phrase.

### 2.7 `bbby billi dila do`

- Category: summon / utility ability.
- Display text: `bbby billi dila do`
- Gameplay effect: defined in `COMBAT_RULES.md` — 3 mana, 4-round cooldown, one server-selected outcome: heal 8, shield 10, or reduce the opponent's next direct attack by 6.
- Presentation: adorable magical cat appears, meows (if audio is enabled), performs the selected outcome and may remain as a cosmetic companion.
- The cat's continued visual presence must not apply unlisted gameplay effects.

### 2.8 `khushi bhut paise wali hai`

- Category: utility attack.
- Display text: `khushi bhut paise wali hai`
- Gameplay effect: 6 damage and steal up to 2 mana; 2 mana cost; 3-round cooldown.
- Mana stolen cannot make the opponent's mana negative and cannot push the caster above the 10-mana cap. Any overflow is lost.
- Presentation: visible coins travel from one character to the other.

### 2.9 `birthday bhul gya`

- Category: manual taunt / contextual reaction.
- Display text: `birthday bhul gya`
- Gameplay effect: none.
- Presentation: brief dramatic sad reaction, floating broken-heart particles or a comic darkened vignette. Do not use intense or prolonged audio by default.

## 3. Extra optional sample lines

These are generic examples, not established personal facts. They should be editable or removable in the settings screen:

- `Sorry bol do`
- `Aaj tumhari galti hai`
- `Skill issue detected`
- `Plot armour activated`
- `Achha baba sorry`
- `Ab toh gaya tu`
- `Rematch karein?`

Do not add a gender-based privilege or a hidden advantage for one account. If a playful “relationship audit” event is implemented later, it should be cosmetic or symmetric and disabled by default.

## 4. Dialogue event model

Represent dialogue as data with stable IDs. Suggested fields:

- `id`: stable unique identifier.
- `text`: exact display string.
- `category`: taunt, attack, defence, dodge, counter, summon, victory, defeat or contextual.
- `triggerEvent`: stable server event identifier, nullable for manual taunts.
- `animationId`: optional visual reaction identifier.
- `audioAssetId`: optional local audio asset identifier.
- `enabled`: boolean.
- `priority`: used if multiple automatic lines qualify in the same round.

The UI should not decide gameplay triggers by inspecting display text. It should react to structured event IDs such as `COUNTERSPELL_SUCCESS` or `BILLI_SUMMON_RESOLVED`.

## 5. Audio rules

- Text must always communicate the phrase, even when audio is muted or unavailable.
- Audio is optional and has a user-visible mute/volume control.
- Use only recordings supplied by the players or audio assets with a clear license.
- Do not imitate a real person's voice or create a voice clone without that person's explicit consent.
- Keep short effects separate from background music and dialogue volume.
- Respect reduced-motion and mute settings.

## 6. Custom taunts

Each player may add, edit, delete and enable/disable personal text-only taunts.

Validation:

- Trim leading/trailing whitespace.
- Reject empty text.
- Apply a sensible character limit (for example 100 characters).
- Escape/render text safely; never treat it as HTML.
- Limit submission frequency.
- Associate the taunt with the authenticated user on the server; never trust a user ID supplied by the client.
- Custom taunts must not create or modify combat abilities.

## 6a. Companion, skins and v2 lines (rules 2.0.0)

- **Billi the cat** is a procedural companion beside each wizard. It idles, hisses when its owner is hit,
  cheers on a correct guess, powers up when Billi is summoned, celebrates or looks sad at match end and
  dozes after 30 s idle. Its sounds are `cat_meow`, `cat_hiss` and `cat_purr`.
- **Skins** (classic, royal, shadow, fire, frost) are purely cosmetic, chosen in Settings and saved with the
  profile. Both players have all five; nothing is locked.
- **New dialogue lines** follow the same data-driven catalogue (`packages/shared/src/content`): prediction
  results, decoy, fake ultimate, reflection and character ultimates. A line with no audio clip plays a
  short blip on the dialogue channel.
- **Preserved phrases.** All nine required phrases, their triggers and their spelling are unchanged. The
  original `Banka Yadav Attack` behaviour and the Billi summon are kept; only new mechanics were added.

## 7. Acceptance checks

- All nine required phrases appear exactly as configured.
- Gameplay effects match `COMBAT_RULES.md`.
- Both players can access the shared personalized abilities.
- Successful counterspell triggers the counter phrase.
- Lallu shield and Billi summon produce their configured animation events.
- A muted client still receives and displays text dialogue.
- Custom taunts cannot inject HTML or change combat state.
- Missing audio assets never break the match.
