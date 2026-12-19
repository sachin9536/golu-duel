/**
 * Battle phases for the mobile layout. Derived purely from state, never stored:
 * - `choose`: planning and nothing locked yet (drawer open, arena slightly reduced)
 * - `locked`: you locked in and are waiting (drawer collapsed to a status pill)
 * - `watch`: a resolution is playing (drawer and HUD extras slide away, arena nearly full screen)
 */
import type { MatchView } from '@golu/shared';
import type { StageMode } from '../game/Arena';

export type BattlePhase = 'choose' | 'locked' | 'watch';

export function battlePhaseOf(
  view: Pick<MatchView, 'phase' | 'status' | 'yourLockedAction'>,
  animating: boolean,
): BattlePhase {
  if (animating) return 'watch';
  if (view.phase === 'planning' && view.status === 'active' && view.yourLockedAction !== null)
    return 'locked';
  return 'choose';
}

export function stageModeOf(phase: BattlePhase): StageMode {
  return phase === 'watch' ? 'watch' : 'choose';
}
