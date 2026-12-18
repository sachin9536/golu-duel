/**
 * Sound cue helper. The battle HUD asks for the new game-feel cue ids by name; until the audio
 * module knows an id, the given existing id is used instead, so this never needs a cast.
 */
import { resolveSfxId, type SfxId } from '../../audio/sfx';
import type { AudioManager } from '../../audio/audioManager';

export type CueName =
  | 'ui_click'
  | 'ui_pop'
  | 'card_select'
  | 'card_lock'
  | 'opponent_lock'
  | 'card_flip'
  | 'round_start'
  | 'victory'
  | 'defeat'
  | 'banner';

const FALLBACK: Readonly<Record<CueName, SfxId>> = {
  ui_click: 'lock',
  ui_pop: 'cast',
  card_select: 'cast',
  card_lock: 'lock',
  opponent_lock: 'shield',
  card_flip: 'dodge',
  round_start: 'cast',
  victory: 'heal',
  defeat: 'hit',
  banner: 'cast',
};

export function cueId(name: CueName): SfxId {
  return resolveSfxId(name) ?? FALLBACK[name];
}

export function playCue(audio: AudioManager, name: CueName, delayMs = 0): void {
  audio.playSfx(cueId(name), delayMs);
}
