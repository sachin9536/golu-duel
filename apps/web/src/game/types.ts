import type { MatchView, RoundResolutionView, Slot } from '@golu/shared';
import type { Insets, StageMode } from './stageFrame';

/** Which cat: the viewer's own or the opponent's. */
export type CatSide = 'self' | 'opponent';

/** What the React side needs from an arena implementation (Phaser or DOM fallback). */
export interface ArenaController {
  /** Resolves when the animation has finished (or immediately in reduced-motion mode). */
  playResolution: (resolution: RoundResolutionView, viewerSlot: Slot) => Promise<void>;
  /** Show the idle/authoritative state (characters, shields, Savita Billi). */
  setSnapshot: (view: MatchView) => void;
  setReducedMotion: (reduced: boolean) => void;
  /**
   * Stage framing for the battle phases. `null` = automatic (CHOOSE normally, WATCH while a
   * resolution plays). `insets` are the CSS px the HUD / drawer cover on each edge.
   */
  setStageMode?: (mode: StageMode | null, insets?: Insets) => void;
  /**
   * Cosmetic cat petting (purr squish, closed eyes, hearts, optional `cat_purr` sfx). `self` is the
   * viewer's Savita Billi (left), `opponent` the other one. No gameplay effect.
   */
  petCat?: (side: CatSide) => void;
  destroy: () => void;
}
