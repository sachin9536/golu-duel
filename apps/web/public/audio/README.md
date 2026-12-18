# Dialogue audio (optional)

Golu Duel ships **no recordings**. Sound effects and the background music are synthesised in the browser (Web Audio) from original, procedurally generated patterns in `src/audio/music.ts`; there are no licensed tracks. Music starts after the first tap/key, follows master and music volume and mute, and pauses while the tab is hidden. Dialogue text
always appears on screen, even with no audio.

To add spoken lines, put your own audio files in this folder and list them in `manifest.json`:

```json
{
  "assets": {
    "banka_yadav_attack": "/audio/banka_yadav_attack.mp3",
    "pagal_wagal": "/audio/pagal_wagal.mp3"
  }
}
```

- Keys are the `audioAssetId` values from `packages/shared/src/content/phrases.ts`
  (for example `pagal_wagal`, `banka_yadav_attack`, `lallu_defence`, `dosto_bahar`,
  `beheni_pagali`, `shagun_naam`, `billi_dila_do`, `khushi_paise`, `birthday_bhul_gya`).
- Values must be paths that start with `/audio/` (any format the browser can decode: mp3, ogg, m4a, wav).
- Missing files, a missing manifest or undecodable audio are ignored silently.

Only use recordings made by the players themselves or audio with a licence that allows this use.
Do not clone or imitate a real person's voice without their explicit consent.
