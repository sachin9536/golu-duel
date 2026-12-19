/**
 * AudioManager: master mute + effects/dialogue volumes. Every entry point is wrapped so that a
 * missing AudioContext, a blocked autoplay policy, a missing manifest or a failed clip can never
 * throw into gameplay. Text dialogue is rendered by the UI regardless of audio state.
 */
import { SFX_RECIPES, resolveSfxId, type SfxId } from './sfx';
import { computeGains, type ChannelGains } from './gain';
import {
  TICK_MS,
  TrackPlayer,
  rampParam,
  tensionActive,
  trackFor,
  type Scene,
  type SceneOptions,
  type TrackId,
} from './music';
import { isRecord } from '../lib/guards';

export interface AudioSettings {
  masterMuted: boolean;
  /** Overall volume 0..1; the UI may not provide it yet (defaults to 1). */
  masterVolume: number;
  musicVolume: number;
  effectsVolume: number;
  dialogueVolume: number;
}

/** Headroom so music sits under effects at equal slider positions. */
export const MUSIC_HEADROOM = 0.45;

export interface AudioManagerDeps {
  /** Returns a new AudioContext, or null when Web Audio is unavailable. */
  createContext?: () => AudioContext | null;
  fetchImpl?: typeof fetch;
  manifestUrl?: string;
}

function defaultCreateContext(): AudioContext | null {
  try {
    const Ctor: typeof AudioContext | undefined =
      typeof globalThis.AudioContext === 'function' ? globalThis.AudioContext : undefined;
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private ctxFailed = false;
  private settings: AudioSettings = {
    masterMuted: false,
    masterVolume: 1,
    musicVolume: 0.5,
    effectsVolume: 0.8,
    dialogueVolume: 0.8,
  };
  private gains: ChannelGains = computeGains(this.settings);
  private unlocked = false;
  private hidden = false;
  private scene: { scene: Scene; opts: SceneOptions } | null = null;
  private musicBus: GainNode | null = null;
  private musicBusCtx: AudioContext | null = null;
  private current: { id: TrackId; player: TrackPlayer } | null = null;
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private lastBlipAt = 0;
  private readonly onVisibility = (): void => {
    this.setHidden(typeof document !== 'undefined' && document.visibilityState === 'hidden');
  };
  private manifest: Record<string, string> | null = null;
  private manifestPromise: Promise<void> | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer | null>>();
  private readonly createContext: () => AudioContext | null;
  private readonly fetchImpl: typeof fetch;
  private readonly manifestUrl: string;
  private noiseBuffer: AudioBuffer | null = null;
  private output: AudioNode | null = null;
  private outputCtx: AudioContext | null = null;
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(deps: AudioManagerDeps = {}) {
    this.createContext = deps.createContext ?? defaultCreateContext;
    this.fetchImpl = deps.fetchImpl ?? ((...a) => fetch(...a));
    this.manifestUrl = deps.manifestUrl ?? '/audio/manifest.json';
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility);
    }
  }

  /** Current channel gains (master x channel, zero while muted). */
  getGains(): ChannelGains {
    return { ...this.gains };
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  setSettings(patch: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...patch };
    this.gains = computeGains(this.settings);
    this.applyMusicGain();
  }

  /** Must be called from a user gesture (iOS Safari keeps the context suspended until then). */
  unlock(): void {
    this.unlocked = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibility); // idempotent
    }
    try {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    } catch {
      /* never block the UI */
    }
    void this.loadManifest();
    this.applyScene();
  }

  /** Chooses the background music. Safe to call any time; music starts after the first gesture. */
  setScene(scene: Scene, opts: SceneOptions = {}): void {
    this.scene = { scene, opts };
    this.applyScene();
  }

  /** Plays a sound by registry id or alias; unknown names are ignored. */
  playCue(name: string, delayMs = 0): void {
    const id = resolveSfxId(name);
    if (id) this.playSfx(id, delayMs);
  }

  /** Short alias for playCue, used by the UI (e.g. `audio.cue('timer_tick')`). */
  cue(name: string, delayMs = 0): void {
    this.playCue(name, delayMs);
  }

  private setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.applyMusicGain();
    if (hidden) this.stopTicker();
    else {
      this.current?.player.resync();
      this.startTicker();
    }
  }

  private musicAudible(): boolean {
    return !this.hidden && this.gains.music > 0;
  }

  private applyMusicGain(): void {
    const bus = this.musicBus;
    const ctx = this.ctx;
    if (!bus || !ctx) return;
    const target = this.hidden ? 0 : this.gains.music * MUSIC_HEADROOM;
    rampParam(bus.gain, target, ctx.currentTime, 0.08);
    if (this.musicAudible()) {
      this.current?.player.resync();
      this.startTicker();
    } else {
      this.stopTicker();
    }
  }

  private getMusicBus(ctx: AudioContext): GainNode {
    if (this.musicBus && this.musicBusCtx === ctx) return this.musicBus;
    const bus = ctx.createGain();
    bus.gain.value = this.hidden ? 0 : this.gains.music * MUSIC_HEADROOM;
    bus.connect(this.getOutput(ctx));
    this.musicBus = bus;
    this.musicBusCtx = ctx;
    return bus;
  }

  private startTicker(): void {
    if (this.tickTimer !== null || !this.current || !this.musicAudible()) return;
    this.tickTimer = setInterval(() => {
      try {
        this.current?.player.tick();
      } catch {
        /* music must never throw into gameplay */
      }
    }, TICK_MS);
  }

  private stopTicker(): void {
    if (this.tickTimer !== null) clearInterval(this.tickTimer);
    this.tickTimer = null;
  }

  private applyScene(): void {
    try {
      if (!this.unlocked || !this.scene) return;
      const ctx = this.ensureContext();
      if (!ctx) return;
      const { scene, opts } = this.scene;
      const id = trackFor(scene, opts);
      const tension = tensionActive(scene, opts.lowHp);
      if (this.current && this.current.id === id) {
        if (this.current.player.isTensionOn() !== tension) this.current.player.setTension(tension);
        return;
      }
      const now = ctx.currentTime;
      const old = this.current;
      if (old) {
        old.player.stop();
        rampParam(old.player.out.gain, 0, now, 0.35);
        const timer = setTimeout(() => {
          this.timers.delete(timer);
          old.player.dispose();
        }, 2500);
        this.timers.add(timer);
      }
      const player = new TrackPlayer(
        { ctx, noise: this.getNoise(ctx) },
        id,
        this.getMusicBus(ctx),
        now + 0.05,
      );
      rampParam(player.out.gain, 1, now, 0.4);
      player.setTension(tension);
      this.current = { id, player };
      this.applyMusicGain();
    } catch {
      /* ignore */
    }
  }

  private stopMusic(): void {
    this.stopTicker();
    this.current?.player.dispose();
    this.current = null;
  }

  /** The id of the track currently scheduled (for tests and debugging). */
  currentTrack(): TrackId | null {
    return this.current?.id ?? null;
  }

  /** A short chirp when a speech bubble appears and there is no recorded clip. */
  playDialogueBlip(): void {
    try {
      const now = Date.now();
      if (now - this.lastBlipAt < 120) return;
      if (!this.canPlay(this.gains.dialogue)) return;
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      this.lastBlipAt = now;
      this.synth(ctx, 'dialogue_blip', this.gains.dialogue);
    } catch {
      /* ignore */
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (this.ctxFailed) return null;
    const ctx = this.createContext();
    if (!ctx) this.ctxFailed = true;
    this.ctx = ctx;
    return ctx;
  }

  private canPlay(volume: number): boolean {
    return volume > 0;
  }

  /** Schedule an effect `delayMs` from now (used to line effects up with the arena plan). */
  playSfx(id: SfxId, delayMs = 0): void {
    if (delayMs > 0) {
      const timer = setTimeout(() => {
        this.timers.delete(timer);
        this.playSfx(id, 0);
      }, delayMs);
      this.timers.add(timer);
      return;
    }
    try {
      if (!this.canPlay(this.gains.sfx)) return;
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      this.synth(ctx, id, this.gains.sfx);
    } catch {
      /* ignore */
    }
  }

  cancelScheduled(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers.clear();
  }

  private getNoise(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer) return this.noiseBuffer;
    const buf = ctx.createBuffer(1, Math.max(1, Math.floor(ctx.sampleRate)), ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Deterministic pseudo-noise (no Math.random needed for a cosmetic effect).
    let seed = 1234567;
    for (let i = 0; i < data.length; i += 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  /** A soft limiter in front of the speakers keeps stacked effects punchy but never clipping. */
  private getOutput(ctx: AudioContext): AudioNode {
    if (this.output && this.outputCtx === ctx) return this.output;
    let out: AudioNode = ctx.destination;
    try {
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.003;
        comp.release.value = 0.2;
        comp.connect(ctx.destination);
        out = comp;
      }
    } catch {
      out = ctx.destination;
    }
    this.output = out;
    this.outputCtx = ctx;
    return out;
  }

  private synth(ctx: AudioContext, id: SfxId, volume: number): void {
    const recipe = SFX_RECIPES[id];
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = Math.min(1, volume) * 0.6;
    master.connect(this.getOutput(ctx));
    for (const tone of recipe.tones) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = tone.type;
      osc.frequency.setValueAtTime(tone.from, now + tone.start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), now + tone.start + tone.dur);
      g.gain.setValueAtTime(0.0001, now + tone.start);
      if (tone.swell) {
        g.gain.exponentialRampToValueAtTime(tone.gain, now + tone.start + tone.dur * 0.96);
      } else {
        g.gain.exponentialRampToValueAtTime(tone.gain, now + tone.start + 0.01);
      }
      g.gain.exponentialRampToValueAtTime(0.0001, now + tone.start + tone.dur);
      osc.connect(g);
      g.connect(master);
      osc.start(now + tone.start);
      osc.stop(now + tone.start + tone.dur + 0.02);
    }
    for (const n of recipe.noises) {
      const src = ctx.createBufferSource();
      src.buffer = this.getNoise(ctx);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = n.filterType;
      filter.frequency.setValueAtTime(n.filterFrom, now + n.start);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, n.filterTo),
        now + n.start + n.dur,
      );
      const g = ctx.createGain();
      if (n.swell) {
        g.gain.setValueAtTime(0.0001, now + n.start);
        g.gain.exponentialRampToValueAtTime(n.gain, now + n.start + n.dur * 0.96);
      } else {
        g.gain.setValueAtTime(n.gain, now + n.start);
      }
      g.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(master);
      src.start(now + n.start);
      src.stop(now + n.start + n.dur + 0.02);
    }
  }

  /** Loads /audio/manifest.json once. Failure (404, bad JSON, offline) leaves the manifest empty. */
  loadManifest(): Promise<void> {
    this.manifestPromise ??= (async () => {
      try {
        const res = await this.fetchImpl(this.manifestUrl, { credentials: 'same-origin' });
        if (!res.ok) {
          this.manifest = {};
          return;
        }
        const json: unknown = await res.json();
        const assets = isRecord(json) && isRecord(json.assets) ? json.assets : {};
        const out: Record<string, string> = {};
        for (const [k, v] of Object.entries(assets)) {
          if (typeof v === 'string' && v.startsWith('/audio/') && !v.includes('..')) out[k] = v;
        }
        this.manifest = out;
      } catch {
        this.manifest = {};
      }
    })();
    return this.manifestPromise;
  }

  hasDialogueAsset(assetId: string | null): boolean {
    return assetId !== null && this.manifest !== null && assetId in this.manifest;
  }

  /** Plays an owner-supplied dialogue clip if one is listed in the manifest; otherwise a no-op. */
  async playDialogue(assetId: string | null): Promise<void> {
    try {
      if (!this.canPlay(this.gains.dialogue)) return;
      if (assetId === null) {
        this.playDialogueBlip();
        return;
      }
      await this.loadManifest();
      const url = this.manifest?.[assetId];
      if (url === undefined) {
        this.playDialogueBlip();
        return;
      }
      const ctx = this.ensureContext();
      if (!ctx || ctx.state !== 'running') return;
      let pending = this.buffers.get(assetId);
      if (!pending) {
        pending = this.fetchImpl(url, { credentials: 'same-origin' })
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .then((ab) => (ab ? ctx.decodeAudioData(ab) : null))
          .catch(() => null);
        this.buffers.set(assetId, pending);
      }
      const buffer = await pending;
      if (!buffer || !this.canPlay(this.gains.dialogue)) return;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const g = ctx.createGain();
      g.gain.value = this.gains.dialogue;
      src.connect(g);
      g.connect(ctx.destination);
      src.start();
    } catch {
      /* missing or undecodable audio must never affect gameplay */
    }
  }

  dispose(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibility);
    }
    this.stopMusic();
    this.musicBus = null;
    this.musicBusCtx = null;
    this.cancelScheduled();
    const ctx = this.ctx;
    this.ctx = null;
    this.output = null;
    this.outputCtx = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => undefined);
  }
}
