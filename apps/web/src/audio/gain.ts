/** Volume channel maths: master x channel, zero while muted. Pure and unit-tested. */
export interface VolumeSettings {
  masterMuted: boolean;
  /** Overall volume 0..1 (defaults to 1 when the UI does not provide one). */
  masterVolume: number;
  musicVolume: number;
  effectsVolume: number;
  dialogueVolume: number;
}

export interface ChannelGains {
  music: number;
  sfx: number;
  dialogue: number;
}

export function clamp01(n: unknown, fallback: number): number {
  return typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

export function computeGains(s: VolumeSettings): ChannelGains {
  if (s.masterMuted) return { music: 0, sfx: 0, dialogue: 0 };
  const master = clamp01(s.masterVolume, 1);
  return {
    music: master * clamp01(s.musicVolume, 0),
    sfx: master * clamp01(s.effectsVolume, 0),
    dialogue: master * clamp01(s.dialogueVolume, 0),
  };
}

/** Reads `masterVolume` defensively: the settings state may not carry the field yet. */
export function readMasterVolume(settings: object): number {
  const v: unknown = Object.entries(settings).find(([k]) => k === 'masterVolume')?.[1];
  return clamp01(v, 1);
}
