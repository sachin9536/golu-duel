import type { MatchView, RoundResolutionView, Slot } from '@golu/shared';
import type { Insets, StageMode } from './stageFrame';

/** What the React side needs from an arena implementation (Phaser or DOM fallback). */
export interface ArenaController {
  /** Resolves when the animation has finished (or immediately in reduced-motion mode). */
  playResolution: (resolution: RoundResolutionView, viewerSlot: Slot) => Promise<void>;
  /** Show the idle/authoritative state (characters, shields, Billi). */
  setSnapshot: (view: MatchView) => void;
  setReducedMotion: (reduced: boolean) => void;
  /**
   * Stage framing for the battle phases. `null` = automatic (CHOOSE normally, WATCH while a
   * resolution plays). `insets` are the CSS px the HUD / drawer cover on each edge.
   */
  setStageMode?: (mode: StageMode | null, insets?: Insets) => void;
  destroy: () => void;
}
