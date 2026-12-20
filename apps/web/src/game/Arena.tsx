/**
 * <Arena>: lazy-loads Phaser (separate chunk) and drives it from authoritative props. If Phaser or
 * WebGL/canvas cannot start, a simple DOM arena takes over so the match stays playable.
 */
import { useContext, useEffect, useRef, useState, type RefObject } from 'react';
import type { MatchView, RoundResolutionView, Slot } from '@golu/shared';
import { AppContext } from '../app/context';
import { CharacterArt } from '../ui/common/CharacterArt';
import { sideOf, type Side } from './choreography';
import { modelFromView } from './model';
import type { ArenaController, CatSide } from './types';
import type { Insets, StageMode } from './stageFrame';

export interface ArenaResolution {
  seq: number;
  resolution: RoundResolutionView;
}

/**
 * Framing hint from the battle UI (defined in stageFrame.ts). `choose`: the drawer is open and the
 * stage is slightly reduced. `watch`: a resolution is playing and the stage fills the area.
 */
export type { StageMode } from './stageFrame';

export interface ArenaProps {
  view: MatchView;
  resolution: ArenaResolution | null;
  viewerSlot: Slot;
  reducedMotion: boolean;
  /**
   * Battle phase framing: 'choose' leaves room for the HUD and card drawer, 'watch' scales the
   * stage to fill the area. Omitted = automatic: choose, but watch while a resolution plays.
   */
  stageMode?: StageMode;
  /** CSS px the HUD / drawer cover on each edge of the arena (defaults: slim top bar only). */
  stageInsets?: Insets;
  onResolutionDone?: (seq: number) => void;
  /**
   * A Savita Billi was tapped/clicked (the arena already pets it: purr + hearts). Cosmetic only.
   * Taps only reach the cats; everything else in the arena stays untouched.
   */
  onCatTap?: (side: CatSide) => void;
  /** Receives the live controller (null until Phaser is ready), e.g. to call `petCat`. */
  controllerOut?: RefObject<ArenaController | null>;
}

type Mode = 'loading' | 'phaser' | 'fallback';

export function Arena({
  view,
  resolution,
  viewerSlot,
  reducedMotion,
  stageMode,
  stageInsets,
  onResolutionDone,
  onCatTap,
  controllerOut,
}: ArenaProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<Mode>('loading');
  const controllerRef = useRef<ArenaController | null>(null);
  const viewRef = useRef(view);
  const reducedRef = useRef(reducedMotion);
  const stageRef = useRef({ mode: stageMode ?? null, insets: stageInsets });
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const lastSeqRef = useRef<number>(resolution?.seq ?? 0);
  const doneRef = useRef(onResolutionDone);
  const catTapRef = useRef(onCatTap);
  const exposeRef = useRef(controllerOut);
  const audio = useContext(AppContext)?.audio ?? null;
  const audioRef = useRef(audio);

  useEffect(() => {
    viewRef.current = view;
    doneRef.current = onResolutionDone;
    catTapRef.current = onCatTap;
    exposeRef.current = controllerOut;
    audioRef.current = audio;
  });

  // Create the controller once per mount.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    let cancelled = false;
    let created: ArenaController | null = null;
    import('./phaserArena')
      .then((m) =>
        m.createArenaController(container, {
          reducedMotion: reducedRef.current,
          stageMode: stageRef.current.mode,
          ...(stageRef.current.insets ? { stageInsets: stageRef.current.insets } : {}),
          onSfx: (id) => {
            audioRef.current?.playSfx(id);
          },
          onCatTap: (side) => {
            catTapRef.current?.(side);
          },
        }),
      )
      .then((c) => {
        if (cancelled) {
          c.destroy();
          return;
        }
        created = c;
        controllerRef.current = c;
        if (exposeRef.current) exposeRef.current.current = c;
        c.setSnapshot(viewRef.current);
        setMode('phaser');
      })
      .catch((err: unknown) => {
        console.warn('Phaser arena unavailable, using the simple arena instead.', err);
        if (!cancelled) setMode('fallback');
      });
    return () => {
      cancelled = true;
      controllerRef.current = null;
      if (exposeRef.current) exposeRef.current.current = null;
      created?.destroy();
    };
  }, []);

  useEffect(() => {
    reducedRef.current = reducedMotion;
    controllerRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  const insetKey = stageInsets
    ? `${String(stageInsets.top)},${String(stageInsets.right)},${String(stageInsets.bottom)},${String(stageInsets.left)}`
    : '';
  useEffect(() => {
    stageRef.current = { mode: stageMode ?? null, insets: stageInsets };
    controllerRef.current?.setStageMode?.(stageMode ?? null, stageInsets);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- insets are keyed by value (insetKey)
  }, [stageMode, insetKey, mode]);

  // Idle state: follow the authoritative view whenever nothing is animating.
  useEffect(() => {
    const c = controllerRef.current;
    // A fresh resolution animates first and ends on the snapshot itself (see below).
    const resolutionPending = resolution !== null && resolution.seq !== lastSeqRef.current;
    if (c && !resolutionPending)
      queueRef.current = queueRef.current.then(() => {
        c.setSnapshot(view);
      });
  }, [view, mode, resolution]);

  // Play each new resolution once, in order; end on the authoritative snapshot.
  useEffect(() => {
    if (!resolution || resolution.seq === lastSeqRef.current) return;
    lastSeqRef.current = resolution.seq;
    const { seq: thisSeq, resolution: res } = resolution;
    const run = async (): Promise<void> => {
      const c = controllerRef.current;
      try {
        await c?.playResolution(res, viewerSlot);
      } catch (err) {
        console.warn('Arena animation failed', err);
      }
      controllerRef.current?.setSnapshot(viewRef.current);
      doneRef.current?.(thisSeq);
    };
    queueRef.current = queueRef.current.then(run);
  }, [resolution, viewerSlot]);

  // The DOM fallback has nothing to animate: acknowledge resolutions immediately.
  useEffect(() => {
    if (mode === 'fallback' && resolution) doneRef.current?.(resolution.seq);
  }, [mode, resolution]);

  return (
    <div className="arena" data-testid="arena" data-mode={mode} data-stage={stageMode ?? 'auto'}>
      <div className="arena__canvas" ref={containerRef} aria-hidden={mode === 'fallback'} />
      {mode === 'fallback' && (
        <ArenaFallback
          view={view}
          resolution={resolution}
          viewerSlot={viewerSlot}
          onCatTap={onCatTap}
        />
      )}
      {mode === 'loading' && <div className="arena__loading">Loading arena…</div>}
    </div>
  );
}

function ArenaFallback({
  view,
  resolution,
  viewerSlot,
  onCatTap,
}: {
  view: MatchView;
  resolution: ArenaResolution | null;
  viewerSlot: Slot;
  onCatTap?: (side: CatSide) => void;
}) {
  const model = modelFromView(view);
  const [clearedSeq, setClearedSeq] = useState(0);
  const seq = resolution?.seq ?? 0;
  const flash: Partial<Record<Side, string>> = {};
  if (resolution && seq !== clearedSeq) {
    for (const e of resolution.resolution.events) {
      if (e.type === 'DAMAGE_DEALT') flash[sideOf(e.target, viewerSlot)] = 'hit';
      else if (e.type === 'ATTACK_DODGED') flash[sideOf(e.defender, viewerSlot)] = 'dodge';
      else if (e.type === 'SHIELD_GAINED') flash[sideOf(e.player, viewerSlot)] ??= 'shield';
      else if (e.type === 'HEALED') flash[sideOf(e.player, viewerSlot)] ??= 'heal';
    }
  }
  useEffect(() => {
    if (seq === 0) return undefined;
    const t = setTimeout(() => {
      setClearedSeq(seq);
    }, 700);
    return () => {
      clearTimeout(t);
    };
  }, [seq]);
  if (!model) return null;
  return (
    <div className="arena-fallback" data-testid="arena-fallback">
      {(['left', 'right'] as const).map((side) => {
        const m = model[side];
        return (
          <div
            key={side}
            className={`arena-fallback__side arena-fallback__side--${side} ${flash[side] ? `is-${flash[side]}` : ''}`}
          >
            {m.hasShield && (
              <span
                className={`arena-fallback__shield ${m.golden ? 'is-golden' : ''}`}
                aria-hidden="true"
              />
            )}
            <CharacterArt
              id={m.characterId}
              size={84}
              facing={side === 'left' ? 'right' : 'left'}
            />
            {m.billi && (
              <span
                className="arena-fallback__billi"
                role="img"
                aria-label="Savita Billi the cat"
                onClick={() => {
                  onCatTap?.(side === 'left' ? 'self' : 'opponent');
                }}
              >
                🐱
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
