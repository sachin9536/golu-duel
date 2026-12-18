import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from '../src/audio/audioManager';
import { SFX_IDS, SFX_RECIPES } from '../src/audio/sfx';

function fakeCtx(state: AudioContextState = 'running') {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const node = () => ({ connect: vi.fn(), start: vi.fn(), stop: vi.fn() });
  const created = { oscillators: 0, sources: 0 };
  const ctx = {
    state,
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createGain: () => ({ ...node(), gain: param() }),
    createOscillator: () => {
      created.oscillators += 1;
      return { ...node(), type: 'sine', frequency: param() };
    },
    createBiquadFilter: () => ({ ...node(), type: 'lowpass', frequency: param() }),
    createBufferSource: () => {
      created.sources += 1;
      return { ...node(), buffer: null };
    },
    createBuffer: () => ({ getChannelData: () => new Float32Array(8000) }),
    decodeAudioData: vi.fn(() => Promise.resolve({})),
  };
  // Test double for the Web Audio API surface the manager uses.
  return { ctx: ctx as unknown as AudioContext, created };
}

describe('AudioManager', () => {
  it('never throws when AudioContext is unavailable', () => {
    const audio = new AudioManager({ createContext: () => null });
    expect(() => {
      audio.unlock();
      for (const id of SFX_IDS) audio.playSfx(id);
    }).not.toThrow();
  });

  it('never throws when the context constructor throws', () => {
    const audio = new AudioManager({
      createContext: () => {
        throw new Error('blocked');
      },
    });
    expect(() => {
      audio.unlock();
      audio.playSfx('hit');
    }).not.toThrow();
  });

  it('tolerates a missing or malformed manifest', async () => {
    for (const fetchImpl of [
      vi.fn(() => Promise.resolve(new Response('nope', { status: 404 }))),
      vi.fn(() => Promise.resolve(new Response('{not json', { status: 200 }))),
      vi.fn(() => Promise.reject(new TypeError('offline'))),
    ]) {
      const audio = new AudioManager({ createContext: () => null, fetchImpl });
      await expect(audio.loadManifest()).resolves.toBeUndefined();
      await expect(audio.playDialogue('pagal_wagal')).resolves.toBeUndefined();
      expect(audio.hasDialogueAsset('pagal_wagal')).toBe(false);
    }
  });

  it('accepts only /audio/ paths from the manifest', async () => {
    const manifest = {
      assets: { good: '/audio/a.mp3', evil: 'https://example.com/x.mp3', up: '/audio/../x' },
    };
    const audio = new AudioManager({
      createContext: () => null,
      fetchImpl: vi.fn(() => Promise.resolve(new Response(JSON.stringify(manifest)))),
    });
    await audio.loadManifest();
    expect(audio.hasDialogueAsset('good')).toBe(true);
    expect(audio.hasDialogueAsset('evil')).toBe(false);
    expect(audio.hasDialogueAsset('up')).toBe(false);
  });

  it('synthesises effects when running and not muted', () => {
    const { ctx, created } = fakeCtx();
    const audio = new AudioManager({ createContext: () => ctx });
    audio.unlock();
    audio.playSfx('hit');
    expect(created.oscillators).toBeGreaterThan(0);
    expect(created.sources).toBeGreaterThan(0);
  });

  it('is silent when master-muted or the effects volume is zero', () => {
    const { ctx, created } = fakeCtx();
    const audio = new AudioManager({ createContext: () => ctx });
    audio.unlock();
    audio.setSettings({ masterMuted: true });
    audio.playSfx('hit');
    audio.setSettings({ masterMuted: false, effectsVolume: 0 });
    audio.playSfx('coins');
    expect(created.oscillators).toBe(0);
  });

  it('does nothing while the context is still suspended (before a user gesture)', () => {
    const { ctx, created } = fakeCtx('suspended');
    const audio = new AudioManager({ createContext: () => ctx });
    audio.playSfx('banka');
    expect(created.oscillators).toBe(0);
  });

  it('has a recipe for every contract id and synthesises each without throwing', () => {
    for (const id of [
      'ui_click',
      'ui_pop',
      'card_select',
      'card_lock',
      'opponent_lock',
      'card_flip',
      'round_start',
      'victory',
      'defeat',
      'banner',
    ] as const) {
      expect(SFX_IDS).toContain(id);
      expect(SFX_RECIPES[id].tones.length + SFX_RECIPES[id].noises.length).toBeGreaterThan(0);
    }
    const { ctx, created } = fakeCtx();
    const audio = new AudioManager({ createContext: () => ctx });
    audio.unlock();
    for (const id of SFX_IDS) {
      expect(() => {
        audio.playSfx(id);
      }).not.toThrow();
    }
    expect(created.oscillators).toBeGreaterThan(SFX_IDS.length);
  });

  it('builds the Banka sound as a rising charge followed by a boom', () => {
    const r = SFX_RECIPES.banka;
    const charge = r.tones.filter((t) => t.swell);
    expect(charge.length).toBeGreaterThan(0);
    for (const t of charge) expect(t.to).toBeGreaterThan(t.from);
    const boom = r.tones.filter((t) => !t.swell);
    expect(Math.min(...boom.map((t) => t.start))).toBeGreaterThan(2);
  });

  it('routes through a limiter when the browser offers one', () => {
    const { ctx } = fakeCtx();
    const connect = vi.fn();
    Object.assign(ctx, {
      createDynamicsCompressor: () => ({
        connect,
        threshold: { value: 0 },
        knee: { value: 0 },
        ratio: { value: 0 },
        attack: { value: 0 },
        release: { value: 0 },
      }),
    });
    const audio = new AudioManager({ createContext: () => ctx });
    audio.unlock();
    audio.playSfx('hit');
    expect(connect).toHaveBeenCalledTimes(1);
  });
});
