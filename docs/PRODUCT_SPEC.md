# Golu Duel — Product Specification

**Document status:** Initial product specification  
**Version:** 1.0  
**Product type:** Private two-player browser game  
**Primary devices:** Phones and laptops  
**Genre:** 2D fantasy, simultaneous turn-based combat

## 1. Product vision

Golu Duel is a small, personal browser game for exactly two people. Each player chooses a magical character and fights the other using spells, defensive abilities, elemental interactions, character powers and personalized inside-joke abilities.

It should be easy to understand, fun to replay and technically reliable. Its personality comes from the two players' phrases and shared jokes, not from a large amount of generic fantasy lore.

**Experience principle:** a match should feel like a playful magical duel between two friends, with enough strategy that the same strongest attack cannot win every time.

## 2. Target players and access model

- There are exactly two authorized player accounts in the initial release.
- Accounts are created by the project owner through a private provisioning process. There is no public registration page.
- Either authorized player can sign in from their phone or laptop.
- Both players can join the same private lobby and start a match.
- There is no public matchmaking, public player directory or anonymous spectator mode in v1.
- Both players receive equal access to the same game mechanics, characters, special abilities and personal phrasebook.

The game must not assume which account belongs to which gender, and must not grant hidden combat advantages based on account identity.

## 3. Core match loop

1. A player signs in.
2. The player enters the private lobby.
3. The second authorized player signs in and joins the lobby.
4. Both players choose a character and mark themselves ready.
5. The server creates a match and initializes the authoritative game state.
6. Each round, both players independently select one combat action.
7. Each submitted action is locked and hidden from the opponent until both actions are locked.
8. The server validates and resolves both actions as one round.
9. Both clients receive the same ordered combat events and animate the result.
10. The next round begins, or the server ends the match and saves the result.
11. Either player can request a rematch.

A player may refresh or briefly disconnect without losing the match. On reconnection, the server restores the current authoritative state. The initial release does not need a short turn timer; do not force a player to make a move while they are temporarily away.

## 4. Core game properties

- Two players per match.
- 100 starting health per player.
- Simultaneous action selection.
- One primary combat action per player per round.
- Mana and cooldowns constrain repeated abilities.
- A separate ultimate meter fuels the legendary Banka Yadav attack.
- Health, mana, cooldowns, shields, status effects and outcomes are calculated on the server.
- A match ends when one player reaches zero health after a complete round has resolved. If both reach zero in the same round, the match is a draw.

The exact initial values and resolution order are in `COMBAT_RULES.md`.

## 5. Character system

The first roster contains six playable archetypes:

1. **Pyromancer** — aggressive fire damage and burn pressure.
2. **Frost Witch** — control and freeze interactions.
3. **Stormcaller** — lightning damage and soaked-target interactions.
4. **Necromancer** — shadow damage and limited self-healing.
5. **Earth Guardian** — shields and durability.
6. **Shadow Mage** — evasion, deception and curses.

For the first playable version, each character has:

- A distinct passive.
- A distinct signature ability.
- A readable description of their playstyle.
- A visual identity and a small set of battle animations.

The shared legendary ability is **Banka Yadav Attack**. This keeps the personal joke available to both players regardless of character choice. Character-specific ultimate variants may be added after the core combat has been tested; do not block the first playable release on a large ultimate catalogue.

Character selection should allow both players to choose the same character unless testing demonstrates a clear reason to prevent it.

## 6. Personalized game identity

Personal phrases are first-class game content. They can appear as:

- A named combat ability.
- A taunt or reaction.
- Dialogue triggered by a combat event.
- An optional audio line when a suitable recording is supplied.

The initial personalized content is defined in `PERSONALIZATION.md`. The exact wording supplied by the players should be preserved, including unusual spelling or repeated letters, because those may be part of the joke.

Additional generic sample lines may be provided, but must be editable or removable. Do not invent personal biographical facts or imply that the game knows private events beyond the phrases explicitly configured by the players.

## 7. Main screens

### 7.1 Login

- Game title and compact visual identity.
- Username and password fields.
- Sign-in button and clear validation feedback.
- No sign-up link or public account creation.
- A logout action after authentication.

### 7.2 Private lobby

- Both authorized player names and connection state.
- Create/challenge or join the current private match.
- Character selection entry point.
- Match history and leaderboard entry points.
- Clear status when the other player is offline.

### 7.3 Character selection

- Six character cards.
- Character illustration or original placeholder.
- Role, passive and signature ability summary.
- Selected state and ready state.
- Usable with touch and mouse.

### 7.4 Battle screen

The battle screen contains:

- Both player names, character art and health bars.
- Mana and ultimate meters.
- Visible status-effect and shield indicators.
- A central 2D arena.
- A spellbook/action panel with clear mana and cooldown information.
- A separate Golu Specials area for personalized abilities.
- A clear lock-in/waiting state.
- A combat log or event feed.
- Dialogue bubbles and reactions.

Opponent action selection must never be visible before both players have locked their action.

### 7.5 Match result

- Winner, loser or draw.
- Final health and character selections.
- Round count and match duration.
- Basic damage dealt/received statistics.
- Rematch request and return-to-lobby actions.

### 7.6 History and leaderboard

Show the results of completed matches and a small two-player comparison. Initial statistics:

- Wins and losses.
- Win percentage.
- Total matches.
- Longest win streak.
- Total damage dealt.
- Favourite character.
- Most-used special ability.

With only two players, keep the leaderboard playful and simple. Do not build a general ranked matchmaking or rating system in v1.

### 7.7 Settings

- Master audio toggle and separate music/effects/dialogue volume if those channels exist.
- Reduced-motion option.
- Optional preferred display name/avatar.
- Custom taunt management (add, edit, delete, enable/disable).
- Logout.

## 8. Mobile and desktop requirements

The application is browser-based and must be usable on:

- iOS Safari.
- Android Chrome.
- Desktop Chrome, Safari, Firefox and Edge.

Requirements:

- Responsive portrait and landscape layouts.
- Touch and mouse input for every essential action.
- Touch targets ideally at least 48 by 48 CSS pixels.
- No hover-only controls.
- No horizontal page overflow at common phone widths.
- Readable text and clear selected/locked states.
- Battle arena scales without stretching character art.
- Do not force device rotation. A gentle landscape suggestion is acceptable.
- Reconnection after backgrounding or a temporary network loss.
- Respect safe areas on phones with notches and home indicators.

The game should be tested on real devices when possible. Desktop viewport emulation is useful but is not a substitute for at least one real phone test.

## 9. Visual direction

- Playful, expressive 2D fantasy.
- Bright, readable elemental effects.
- Character expressions that support the humour.
- Distinctive animations for Banka Yadav Attack, Lallu Defence and the billi summon.
- Dialogue bubbles with readable Hindi/English text.
- Avoid a generic business-dashboard look.

Use simple original placeholder art during early development. Real sprite sheets, recorded dialogue and sound effects can be added later. Only use original or properly licensed assets.

## 10. MVP scope and exclusions

### Must-have for the first complete release

- Two-account authentication with no public signup.
- Private lobby and character selection.
- Simultaneous hidden action selection.
- Server-authoritative combat.
- Six character archetypes with distinct passives/signature abilities.
- Shared spells, defence, status effects and elemental interactions.
- Banka Yadav Attack and the other specified personalized abilities.
- Text dialogue and taunts.
- Responsive mobile and desktop controls.
- Reconnection and match persistence.
- Match history and basic leaderboard.

### Explicitly out of scope for v1

- Public matchmaking or more than two accounts.
- AI opponents.
- In-game purchases, ads or subscriptions.
- 3D graphics.
- Real-money rewards.
- Voice chat.
- A general user-generated ability editor.
- A complex progression/economy system.
- Spectator mode.

Custom **taunts** are allowed, but players must not be able to create arbitrary damage-bearing abilities through the settings UI.

### 10.1 Scope additions in rules 2.0.0

Added to the must-have scope (still two private players, no new social features):

- Seven arenas chosen by the server, with modifiers, visuals and music.
- Round events every third round.
- Character passives with HUD indicators.
- One ultimate per character, with its own cinematic.
- Optional prediction (+1 mana) and bluff cards (Decoy Spell, Spell Reflection, Fake Ultimate).
- A persistent cat companion with five cosmetic skins (no gameplay effect, no unlocks).
- Procedural music and a master/music/effects/dialogue volume mixer.
- Match history shows the arena and round events; the result screen shows guess and bluff stats.

Rules are in `COMBAT_RULES.md` section 15.

## 11. Success criteria

The product is successful when the two authorized players can sign in from separate devices, play a complete match without state desynchronization, understand why each action had its result, reconnect after a temporary disconnect, and see the completed match in their history.

Visual polish and extra jokes matter, but reliability and fair combat come first.
