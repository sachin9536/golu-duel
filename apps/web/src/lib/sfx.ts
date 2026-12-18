import type { AudioManager } from '../audio/audioManager';
import { resolveSfxId } from '../audio/sfx';

/**
 * Plays a UI sound by id. The id list is owned by the audio module; an id it does not know yet is
 * silently skipped, so UI code can ask for new sounds before they exist.
 */
export function playUi(
  audio: Pick<AudioManager, 'playSfx'> | null | undefined,
  id: string,
  delayMs = 0,
): void {
  const known = resolveSfxId(id);
  if (known && audio) audio.playSfx(known, delayMs);
}
