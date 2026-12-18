# Golu Duel — UI Art Direction (v2 "game feel" overhaul)

**Goal:** Golu Duel must feel like a polished mobile fighting/card game (think: arcade duel + collectible
spell cards), not a website. Every screen is a _scene_, every button is a _game button_, every state change
has _motion and sound_. Original art only (code-drawn shapes/SVG/CSS/canvas; OFL/Apache fonts).

## 1. Pillars

1. **Scenes, not pages.** Each screen fills the viewport (100dvh), with no document scrolling and no
   white space. There's a living background behind everything: a deep magical night sky with drifting
   particles and slow-moving runes, parallax mountains, and a glowing horizon. Scrolling happens only
   inside framed regions (rosters, history lists, card trays).
2. **Chunky, tactile controls.** Buttons look like physical game buttons: thick rounded shape, glossy top
   highlight, darker "base" edge (3D lip), bold display font with text stroke/shadow. They press down
   (translateY + shrink lip) on `:active`, bounce on release, and play a click sound. Primary = molten
   gold/orange, Danger = ruby, Secondary = arcane violet, Ghost = translucent glass.
3. **Ornate frames.** Panels look like enchanted plaques/cards rather than rounded divs:
   - double borders (outer dark, inner gold or arcane-glow line);
   - corner ornaments (small CSS/SVG gems);
   - subtle inner vignette and a parchment/rune texture made from CSS gradients;
   - banner ribbons for titles.
4. **Juice everywhere.**
   - Entrances: things slide, pop or scale in with overshoot (`cubic-bezier(.34,1.56,.64,1)`).
   - Numbers count up and down.
   - Bars drain with a delayed "ghost" trail (white/red), like fighting games.
   - Hits cause hit-stop (60–90 ms freeze), a flash, screen shake, particles and a floating damage number
     with a bounce and outline.
   - Big moments get banners: "ROUND 2", "FIGHT!", "LOCKED IN!", "SUPER EFFECTIVE!" (on a Frozen or
     Soaked bonus), "COUNTERED!", "DODGED!", "K.O.!", "DRAW!", "VICTORY", "DEFEAT".
5. **Readable on a phone.**
   - Big type, strong contrast, outlines on text over art.
   - 48 px minimum touch targets, no hover-only information, and safe-area insets respected.
   - Reduced motion (system setting or in-app) swaps movement for fades, with no shake, no hit-stop and
     no particles bursting toward the screen.

## 2. Visual language

- **Palette (keep the existing token names, add new ones):** night indigo `#140b2e` → `#2a1660`
  backgrounds. Gold `#ffc93c` / deep gold `#e08a00` for primary. Arcane violet `#8f5bff`, cyan glow
  `#5fe3ff`, ruby `#ff3d6e`, emerald `#3ddc97`. Each element has its own colour: fire `#ff7a2f`,
  water `#3fa7ff`, ice `#9be7ff`, lightning `#ffe14d`, shadow `#a46bff`, earth `#c79a5b`, coins `#ffcf3f`,
  Banka `#ff2e63`.
- **Fonts (bundled locally via `@fontsource`, OFL licensed):**
  - Display: **Lilita One**, for titles, buttons, banners, numbers. Use a 2–3 px dark stroke via
    `paint-order: stroke` and a drop shadow.
  - Body: **Nunito** (700/800/900), for descriptions.
  - Hindi/English phrases render in the body font, italic, inside comic speech bubbles.
- **Iconography:** keep emoji glyphs as small accents only. Main identities come from drawn art: character
  portraits, card art and element sigils, drawn with SVG/CSS or Phaser shapes.
- **Motion durations:** micro 120–180 ms, UI transitions 250–400 ms, banners 700–1200 ms. Never block
  input for more than about 1.2 s outside the resolution sequence.

## 3. Screen by screen

### Title / Login

- Animated logo "GOLU DUEL": big stroked display text with a crossed-staffs emblem. It shimmers, and sparks
  orbit it.
- The login panel is an ornate plaque. Inputs are inset "stone slots".
- The "Enter the Arena" game button has a pulse glow.
- The two wizards (art from the character renderer) stand silhouetted on either side, idle-bobbing.

### Lobby: "The Duel Hall"

- Two player "nameplates" face each other across a central glowing **VS** emblem. Each nameplate has a
  large avatar portrait in a medallion frame, the display name on a ribbon, and an online gem (pulsing
  green, or grey "away").
- The central call-to-action is a large game button ("Create Duel" / "Join Duel" / "Resume Duel") with a
  shine sweep.
- Secondary navigation is a row of round icon buttons with labels (History scroll, Trophy, Gear, Exit door).

### Character select: fighting-game roster

- A big **preview stage** on top shows the highlighted wizard: large art with an idle animation, the name
  banner, the role and passive, a signature card preview, and stat pips (Attack / Defence / Control /
  Sustain). Derive the pips from a small _display-only_ table in content. Never compute rules from it.
- A **roster grid** of six portrait tiles sits below. Each tile has a character-coloured frame. The
  selected tile gets a glow, a "P1"/"P2" badge, and the opponent's pick marker.
- Ready is a big "READY!" button that turns green with a check stamp. The opponent's ready state shows as
  a stamp on their badge.
- When both are ready: a full-screen **VS splash**. Both portraits slide in from the sides, a lightning
  split runs down the middle, then "VS" slams in, then "FIGHT!", before the battle appears (about 2.2 s;
  reduced motion fades in about 0.6 s).

### Battle: the core

- The **arena is the screen.** The Phaser canvas fills the scene background. The HUD overlays it:
  - **Top HUD (fighting-game style).** Each side has a portrait medallion, an angled health bar
    (gradient, ghost drain trail, flashes on hit, numeric value), a segmented mana crystal row
    (10 gems), an ultimate meter that glows and crackles when full ("ULTIMATE READY"), a shield value
    badge and status icons. Mirrored for the opponent on the right. A round counter medallion sits in
    the centre.
  - **Bottom: spell card hand.** Actions are **cards**, not tiles. Each card is a small
    collectible-style card:
    - element-coloured frame and art area with a drawn sigil;
    - the name in the display font;
    - a cost gem in the corner (mana crystal, or ultimate orb for Banka);
    - a cooldown overlay as a dark radial sweep with a "2" number;
    - unavailable cards desaturated with a reason badge.

    The cards sit in a horizontally scrollable tray with category tabs: Spells / Defence / Signature /
    Golu Specials / Ultimate. On landscape or desktop it becomes a fan or grid on the right. Tapping a
    card raises it (lifts, scales, glows) and shows its description in a tooltip panel. A big
    **LOCK IN** button then slams the card into the centre with a stamp effect and the "LOCKED IN!"
    banner.

  - **Waiting state.** Your locked card sits face-up in a slot by your portrait. The opponent's slot
    shows a face-down card back that wobbles when they lock ("Opponent locked in!").
  - **Reveal.** When the round resolves, both cards flip simultaneously in the centre, VS-style, for
    about 0.6 s, then the arena plays the events.
  - **Dialogue.** Comic speech bubbles pop out of the speaking wizard's side, with a tail, bold outline
    and a slight wiggle, and stay for about 2.5 s.
  - **Taunt and log.** Taunts open from a round "speech" button as a radial/sheet menu. The combat log is
    a collapsible scroll drawer ("Battle Log") showing the explained text.
  - **Forfeit** is a small flag icon button with confirmation.
- **Arena (Phaser) quality bar:**
  - **Background:** layered parallax (sky gradient, twinkling stars, moon with glow, far mountains,
    near hills, floating runic platform under each wizard), drifting fireflies and ambient fog.
  - **Wizards (drawn, not sprites):**
    - each built from multiple shapes, in character colours, with a unique hat, staff orb, robe trim and
      accessory per character;
    - idle breathing (scale Y), robe sway, blinking eyes, a staff orb glow pulse;
    - poses: cast (lean back, arm raise, orb flare), attack (lunge), hurt (knockback, white flash,
      squash), shielded, dodge (smoke poof, phase to a ghost silhouette, return), KO (spin and fall,
      fade to grey), victory (jump and sparkles).
  - **Spell VFX per element:**
    - fire: a fireball with a flame-particle trail and explosion ring;
    - water: a wave arc with droplets;
    - ice: a shard spear with frost burst crystals;
    - lightning: a jagged bolt from the sky with a screen flash;
    - shadow: an orb with a swirling dark trail and a drain beam back to the caster when it heals;
    - earth: rock slabs rising into a wall;
    - coins: an arc of coins with sparkle;
    - Billi: a cute cat that pops out of a portal with hearts, then sits beside the summoner as a
      companion.
  - **Shields:** a hexagonal bubble (golden and bigger for Lallu) that ripples and cracks on absorb.
  - **Counter:** a rune circle that shatters the incoming spell.
  - **Banka Yadav Attack:**
    - the screen dims and a red vignette closes in;
    - the camera zooms toward the caster, who charges with converging particles;
    - a "BANKA YADAV ATTACK!" title card appears;
    - a massive beam/meteor hits, with a white flash, big shake and slow-motion impact;
    - debris follows and the camera returns.
  - **Status visuals on the wizard:** Burning (flame licks), Soaked (drips), Frozen (ice block tint),
    Cursed (purple sigil orbit).
  - **Floating numbers:** big stroked numbers. Red for damage, green for heal, blue for shield absorb,
    and "MISS" for dodged.
  - **Camera:** subtle punch-zoom on big hits, shake scaled to damage, and hit-stop.
  - **Performance:** cap particles (≤ 150 live) and stay smooth at 60 fps on mid phones. All visuals are
    driven only by the server's events (the choreography plan); the arena never computes rules.

### Result

- "VICTORY" (gold, rays spinning behind, confetti burst), "DEFEAT" (desaturated, rain, broken staff),
  "DRAW" (both wizards dizzy, stars orbiting).
- Stat counters count up. The winner's portrait sits on a pedestal.
- "Rematch" is a big pulsing button. When the other player requests a rematch, show a "<name> wants a
  rematch!" ribbon.

### History / Leaderboard / Settings

- History is a "Duel Chronicle" scroll list, with each match as a parchment row showing portraits and a
  result stamp. Match detail is a round-by-round timeline.
- Leaderboard is two trophy podium cards with big numbers, a crown on the leader, and streak flames.
- Settings is a framed "Spellbook settings" panel with game toggles (switches that look like levers or
  gems), volume sliders with gem thumbs, and taunt editing as scroll notes.

## 4. Audio feel

Original Web Audio synthesis, all respecting mute and volumes:

- a UI click and pop on every button;
- card hover/raise "whoosh" on select, a "thunk" stamp on lock-in;
- an opponent-locked chime and a card flip on reveal;
- per-element impact sounds, a heavier Banka sequence (rising charge and boom);
- victory and defeat jingles, plus a short round-start drum.

## 5. Non-negotiables (unchanged)

- Server-authoritative. UI and Phaser render server views and events only.
- Every `data-testid` documented in `apps/web/TESTIDS.md` keeps working (rename only with e2e updates).
  E2E and all gates must pass.
- Touch and mouse, no hover-only controls, 48 px targets, safe areas, portrait and landscape, no
  horizontal overflow from 320 px, reduced motion fully respected.
- Phrases come from `packages/shared` content and render as text nodes only. Never use innerHTML.
- No copyrighted or unclear assets. Only fonts with OFL/Apache licences via `@fontsource`.
