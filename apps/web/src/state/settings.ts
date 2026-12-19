import type { SettingsPatch } from '../net/api';
import { DEFAULT_CAT_SKIN, isCatSkin, type CatSkin } from '@golu/shared';
import { isRecord } from '../lib/guards';

export type ReducedMotionPref = 'system' | 'on' | 'off';

export interface UiSettings {
  reducedMotion: ReducedMotionPref;
  masterMuted: boolean;
  masterVolume: number;
  musicVolume: number;
  effectsVolume: number;
  dialogueVolume: number;
  catSkin: CatSkin;
  /** Phone vibration on big hits (Android only). */
  vibration: boolean;
}

export const DEFAULT_SETTINGS: UiSettings = {
  reducedMotion: 'system',
  masterMuted: false,
  masterVolume: 1,
  musicVolume: 0.5,
  effectsVolume: 0.8,
  dialogueVolume: 0.8,
  catSkin: DEFAULT_CAT_SKIN,
  vibration: true,
};

const STORAGE_KEY = 'golu.ui-prefs';

function clamp01(n: unknown, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

export function mergeSettings(base: UiSettings, patch: SettingsPatch): UiSettings {
  return {
    reducedMotion: patch.reducedMotion ?? base.reducedMotion,
    masterMuted: patch.masterMuted ?? base.masterMuted,
    masterVolume: clamp01(patch.masterVolume, base.masterVolume),
    musicVolume: clamp01(patch.musicVolume, base.musicVolume),
    effectsVolume: clamp01(patch.effectsVolume, base.effectsVolume),
    dialogueVolume: clamp01(patch.dialogueVolume, base.dialogueVolume),
    catSkin: patch.catSkin ?? base.catSkin,
    vibration: patch.vibration ?? base.vibration,
  };
}

/** Local cache only; the server profile is the source of truth once loaded. */
export function loadLocalSettings(): UiSettings {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return DEFAULT_SETTINGS;
    const rm = parsed.reducedMotion;
    return mergeSettings(DEFAULT_SETTINGS, {
      ...(rm === 'system' || rm === 'on' || rm === 'off' ? { reducedMotion: rm } : {}),
      ...(typeof parsed.masterMuted === 'boolean' ? { masterMuted: parsed.masterMuted } : {}),
      ...(typeof parsed.masterVolume === 'number' ? { masterVolume: parsed.masterVolume } : {}),
      ...(typeof parsed.vibration === 'boolean' ? { vibration: parsed.vibration } : {}),
      ...(isCatSkin(parsed.catSkin) ? { catSkin: parsed.catSkin } : {}),
      ...(typeof parsed.musicVolume === 'number' ? { musicVolume: parsed.musicVolume } : {}),
      ...(typeof parsed.effectsVolume === 'number' ? { effectsVolume: parsed.effectsVolume } : {}),
      ...(typeof parsed.dialogueVolume === 'number'
        ? { dialogueVolume: parsed.dialogueVolume }
        : {}),
    });
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveLocalSettings(settings: UiSettings): void {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* storage unavailable (private mode): the server profile still holds the values */
  }
}

export function systemPrefersReducedMotion(): boolean {
  try {
    return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function resolveReducedMotion(pref: ReducedMotionPref): boolean {
  if (pref === 'on') return true;
  if (pref === 'off') return false;
  return systemPrefersReducedMotion();
}
