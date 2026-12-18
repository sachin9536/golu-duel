import type { MatchView, RoundResolutionView, Slot } from '@golu/shared';

/** What the React side needs from an arena implementation (Phaser or DOM fallback). */
export interface ArenaController {
  /** Resolves when the animation has finished (or immediately in reduced-motion mode). */
  playResolution: (resolution: RoundResolutionView, viewerSlot: Slot) => Promise<void>;
  /** Show the idle/authoritative state (characters, shields, Billi). */
  setSnapshot: (view: MatchView) => void;
  setReducedMotion: (reduced: boolean) => void;
  destroy: () => void;
}
