/**
 * Pure stage-framing math: where the 800x450 world sits inside its container for the CHOOSE and
 * WATCH phases, in landscape and portrait. No Phaser; unit-tested.
 *
 * The world keeps a rectangle of "important" content (wizards, cats, spell paths, labels) that is
 * never cropped. WATCH scales that rectangle up to fill the whole container; CHOOSE leaves room
 * for the HUD / card drawer (insets) and is slightly smaller.
 */
export const WORLD_W = 800;
export const WORLD_H = 450;

export type StageMode = 'choose' | 'watch';
export type StageLayout = 'wide' | 'tall';

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Slim HUD bars stay on top in every phase; the rest is up to the caller (drawer overlay etc.). */
export const DEFAULT_INSETS: Readonly<Record<StageMode, Insets>> = {
  choose: { top: 46, right: 0, bottom: 0, left: 0 },
  watch: { top: 40, right: 0, bottom: 0, left: 0 },
};

/** CHOOSE shows the arena a little smaller than WATCH. */
export const CHOOSE_FACTOR = 0.92;

export interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/**
 * Never-cropped content. Wide: wizards at 205/595, cats outside them. Tall (portrait): the
 * wizards stand closer together (235/565) with the cats on the inner side, so the box is much
 * narrower and the wizards come out about a third larger than the old fixed 570-wide crop.
 */
export const IMPORTANT_BOX: Readonly<Record<StageLayout, Box>> = {
  wide: { x0: 72, x1: 728, y0: 78, y1: 402 },
  tall: { x0: 168, x1: 632, y0: 96, y1: 402 },
};

/** Wizard x positions per layout (the viewer is on the left). */
export const BASE_POSITIONS: Readonly<Record<StageLayout, { left: number; right: number }>> = {
  wide: { left: 205, right: 595 },
  tall: { left: 235, right: 565 },
};

/** Which side of the wizard the persistent cat stands on, as a multiple of the facing direction. */
export const CAT_OFFSET: Readonly<Record<StageLayout, number>> = { wide: -90, tall: 80 };

export function layoutFor(cw: number, ch: number): StageLayout {
  return cw < ch ? 'tall' : 'wide';
}

export interface StageFrame {
  layout: StageLayout;
  mode: StageMode;
  scale: number;
  /** Size of the 800x450 host in CSS px. */
  width: number;
  height: number;
  /** Host top-left relative to the container, CSS px. */
  left: number;
  top: number;
  /** World x range that is on screen (for floating-label clamping), already inset a little. */
  visibleX: { min: number; max: number };
}

function clampAxis(pos: number, size: number, container: number): number {
  // A host larger than the container never exposes an empty edge; a smaller one stays inside.
  return size >= container
    ? Math.min(0, Math.max(container - size, pos))
    : Math.min(container - size, Math.max(0, pos));
}

export function stageFrame(
  cw: number,
  ch: number,
  mode: StageMode,
  insets: Insets = DEFAULT_INSETS[mode],
): StageFrame {
  const layout = layoutFor(cw, ch);
  const box = IMPORTANT_BOX[layout];
  const ax = insets.left;
  const ay = insets.top;
  const aw = Math.max(40, cw - insets.left - insets.right);
  const ah = Math.max(40, ch - insets.top - insets.bottom);
  const boxW = box.x1 - box.x0;
  const boxH = box.y1 - box.y0;
  const k = mode === 'choose' ? CHOOSE_FACTOR : 1;
  const scale = Math.min(aw / boxW, ah / boxH) * k;
  const width = WORLD_W * scale;
  const height = WORLD_H * scale;
  const bcx = (box.x0 + box.x1) / 2;
  const bcy = (box.y0 + box.y1) / 2;
  const left = clampAxis(ax + aw / 2 - bcx * scale, width, cw);
  // Portrait: a host shorter than the area rests on the bottom edge, so the leftover space is
  // sky behind the HUD instead of a dead band under the lava.
  const centred = ay + ah / 2 - bcy * scale;
  const grounded = ch - insets.bottom - height;
  const top = clampAxis(
    layout === 'tall' && height < ah ? Math.max(centred, grounded) : centred,
    height,
    ch,
  );
  const min = Math.max(0, -left / scale);
  const max = Math.min(WORLD_W, (cw - left) / scale);
  return {
    layout,
    mode,
    scale,
    width,
    height,
    left,
    top,
    visibleX: { min: min + 6, max: max - 6 },
  };
}

/**
 * Back-compat helper kept for callers that only need a size: the CHOOSE frame without insets.
 * (Previously: cover vs fit with a fixed 570/640-wide crop.)
 */
export function stageScale(cw: number, ch: number): number {
  return stageFrame(cw, ch, 'choose', NO_INSETS).scale;
}

/** The label must fit the visible band: returns the scale (<= 1) to apply. */
export function fitScale(contentWidth: number, band: { min: number; max: number }): number {
  const room = Math.max(60, band.max - band.min - 16);
  return contentWidth <= room ? 1 : room / contentWidth;
}
