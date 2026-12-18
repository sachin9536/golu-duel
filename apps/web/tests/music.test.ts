import { describe, expect, it, vi } from 'vitest';
import { ARENA_IDS, ROUND_EVENT_IDS, type CombatEvent } from '@golu/combat-engine';
import { AudioManager } from '../src/audio/audioManager';
import { computeGains, readMasterVolume } from '../src/audio/gain';
import {
  TRACK_IDS,
  collectSteps,
  getTrack,
  midiToHz,
  parseHits,
  parseNotes,
  sceneOfScreen,
  stepSeconds,
  tensionActive,
  trackFor,
} from '../src/audio/music';
import { eventCues, sfxForEvent, ROUND_EVENT_SFX, ULTIMATE_SFX } from '../src/audio/eventCues';
import { SFX_IDS, SFX_RECIPES, resolveSfxId } from '../src/audio/sfx';
import { playUi } from '../src/lib/sfx';

describe('sequencer timing', () => {
  it('computes step length from bpm', () => {
    expect(stepSeconds(120)).toBeCloseTo(0.125);
    expect(stepSeconds(60)).toBeCloseTo(0.25);
  });
  it('maps midi to hz', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(57)).toBeCloseTo(220);
  });
  it('schedules steps inside the look-ahead window and wraps loops', () => {
    const r = collectSteps({ step: 0, time: 1 }, 1, 0.3, 0.125, 4, true);
    expect(r.due.map((d) => d.step)).toEqual([0, 1, 2]);
    expect(r.due[1]?.time).toBeCloseTo(1.125);
    expect(r.cursor.step).toBe(3);
    const w = collectSteps({ step: 3, time: 1 }, 1, 0.3, 0.125, 4, true);
    expect(w.due.map((d) => d.step)).toEqual([3, 0, 1]);
  });
  it('stops a non-looping track', () => {
    const r = collectSteps({ step: 3, time: 1 }, 1, 1, 0.125, 4, false);
    expect(r.due.map((d) => d.step)).toEqual([3]);
    expect(r.ended).toBe(true);
  });
  it('snaps a stale cursor forward', () => {
    const r = collectSteps({ step: 0, time: 0 }, 10, 0.2, 0.125, 8, true);
    expect(r.due[0]?.time).toBeGreaterThanOrEqual(10);
  });
  it('parses notes and hits', () => {
    expect(parseNotes('a4 . c#5 eb3')).toEqual([69, null, 73, 51]);
    expect(() => parseNotes('zz')).toThrow();
    expect(parseHits('x..# ')).toEqual([true, false, false, true]);
  });
  it('every track has patterns that tile its loop', () => {
    for (const id of TRACK_IDS) {
      const def = getTrack(id);
      for (const v of [...def.voices, ...(def.tension ?? [])]) {
        const len = v.kind === 'drum' ? v.hits.length : v.notes.length;
        expect(def.steps % len, id).toBe(0);
      }
    }
  });
});

describe('gain computation', () => {
  const base = {
    masterMuted: false,
    masterVolume: 0.5,
    musicVolume: 0.8,
    effectsVolume: 0.6,
    dialogueVolume: 1,
  };
  it('multiplies master by channel', () => {
    const g = computeGains(base);
    expect(g.music).toBeCloseTo(0.4);
    expect(g.sfx).toBeCloseTo(0.3);
    expect(g.dialogue).toBeCloseTo(0.5);
  });
  it('mutes everything', () => {
    expect(computeGains({ ...base, masterMuted: true })).toEqual({ music: 0, sfx: 0, dialogue: 0 });
  });
  it('clamps and defaults master to 1', () => {
    expect(computeGains({ ...base, masterVolume: 5, musicVolume: -1 }).music).toBe(0);
    expect(readMasterVolume({})).toBe(1);
    expect(readMasterVolume({ masterVolume: 0.3 })).toBe(0.3);
  });
});

describe('scene to track', () => {
  it('picks a track per scene and arena', () => {
    expect(trackFor('menu')).toBe('menu');
    expect(trackFor('select')).toBe('select');
    expect(trackFor('battle')).toBe('battle_moonlit_plains');
    for (const a of ARENA_IDS) expect(TRACK_IDS).toContain(trackFor('battle', { arenaId: a }));
    expect(trackFor('result', { outcome: 'defeat' })).toBe('stinger_defeat');
    expect(trackFor('result')).toBe('stinger_victory');
  });
  it('tension only in battle under low hp', () => {
    expect(tensionActive('battle', true)).toBe(true);
    expect(tensionActive('menu', true)).toBe(false);
    expect(tensionActive('battle', false)).toBe(false);
  });
  it('maps screens', () => {
    expect(sceneOfScreen('lobby')).toBe('menu');
    expect(sceneOfScreen('battle')).toBe('battle');
  });
});

describe('cue registry coverage', () => {
  it('has a recipe for every id', () => {
    for (const id of SFX_IDS)
      expect(SFX_RECIPES[id].tones.length + SFX_RECIPES[id].noises.length).toBeGreaterThan(0);
  });
  it('covers every round event and character ultimate', () => {
    for (const id of ROUND_EVENT_IDS) expect(ROUND_EVENT_SFX[id]).toBeDefined();
    for (const id of [
      'inferno',
      'absolute_zero',
      'thunder_god',
      'deaths_embrace',
      'titans_bulwark',
      'shadow_feint',
    ] as const)
      expect(ULTIMATE_SFX[id]).toBeDefined();
  });
  it('maps every new event type', () => {
    const evs: CombatEvent[] = [
      {
        type: 'PREDICTION_RESOLVED',
        player: 0,
        predicted: 'attack',
        actual: 'attack',
        correct: true,
        foiledByDecoy: false,
        manaGained: 1,
        chargeGained: 1,
        readyOnRound: 1,
      },
      {
        type: 'PREDICTION_RESOLVED',
        player: 0,
        predicted: 'attack',
        actual: 'defence',
        correct: false,
        foiledByDecoy: false,
        manaGained: 0,
        chargeGained: 0,
        readyOnRound: 1,
      },
      { type: 'DECOY_TRIGGERED', player: 0, foiledPlayer: 1 },
      { type: 'FAKE_ULTIMATE_REVEALED', player: 0, punished: true, manaDrained: 1, manaGained: 0 },
      { type: 'SPELL_REFLECTED', player: 0, attacker: 1, reflectedActionId: 'fireball', damage: 5 },
      {
        type: 'PASSIVE_TRIGGERED',
        player: 0,
        passive: 'heat' as never,
        effect: 'stack_gained',
        stacks: 1,
      },
      { type: 'ROUND_EVENT', round: 3, event: { id: 'mana_storm', element: null } },
    ];
    for (const e of evs) expect(sfxForEvent(e)).not.toBeNull();
    expect(sfxForEvent(evs[0] as CombatEvent)).toBe('prediction_correct');
    expect(sfxForEvent(evs[1] as CombatEvent)).toBe('prediction_wrong');
    // prediction, decoy, fake ultimate, reflect and passive cues come from the arena plan
    expect(eventCues(evs).map((c) => c.sfx)).toEqual(['event_mana_storm']);
    expect(
      sfxForEvent({ type: 'ACTION_REVEALED', player: 0, actionId: 'inferno', prediction: null }),
    ).toBe('ult_inferno');
  });
  it('resolves aliases for cue lookup and playUi', () => {
    expect(resolveSfxId('meow')).toBe('cat_meow');
    expect(resolveSfxId('ultimate_inferno')).toBe('ult_inferno');
    expect(resolveSfxId('event_mana_storm')).toBe('event_mana_storm');
    expect(resolveSfxId('nonsense')).toBeNull();
    const audio = { playSfx: vi.fn() };
    playUi(audio, 'hiss');
    expect(audio.playSfx).toHaveBeenCalledWith('cat_hiss', 0);
  });
});

function fakeCtx() {
  const param = () => ({
    value: 0,
    setValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    setTargetAtTime: vi.fn(),
  });
  const node = () => ({ connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn() });
  const gains: Array<{ gain: ReturnType<typeof param> }> = [];
  const ctx = {
    state: 'running',
    currentTime: 0,
    sampleRate: 8000,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    close: vi.fn(() => Promise.resolve()),
    createGain: () => {
      const g = { ...node(), gain: param() };
      gains.push(g);
      return g;
    },
    createDelay: () => ({ ...node(), delayTime: { value: 0 } }),
    createOscillator: () => ({ ...node(), type: 'sine', frequency: param(), detune: param() }),
    createBiquadFilter: () => ({ ...node(), type: 'lowpass', frequency: param() }),
    createBufferSource: () => ({ ...node(), buffer: null }),
    createBuffer: () => ({ getChannelData: () => new Float32Array(8000) }),
  };
  return { ctx: ctx as unknown as AudioContext, gains, raw: ctx };
}

describe('AudioManager music', () => {
  it('does nothing before unlock, then plays the scene track and crossfades', () => {
    vi.useFakeTimers();
    const { ctx } = fakeCtx();
    const audio = new AudioManager({ createContext: () => ctx });
    audio.setScene('menu');
    expect(audio.currentTrack()).toBeNull();
    audio.unlock();
    expect(audio.currentTrack()).toBe('menu');
    audio.setScene('battle', { arenaId: 'volcanic_crater', lowHp: true });
    expect(audio.currentTrack()).toBe('battle_volcanic_crater');
    vi.advanceTimersByTime(100);
    audio.dispose();
    vi.useRealTimers();
  });
  it('respects mute and master volume in gains and survives hidden tab', () => {
    const { ctx } = fakeCtx();
    const audio = new AudioManager({ createContext: () => ctx });
    audio.setSettings({ masterVolume: 0.5, musicVolume: 1 });
    expect(audio.getGains().music).toBeCloseTo(0.5);
    audio.setSettings({ masterMuted: true });
    expect(audio.getGains().sfx).toBe(0);
    audio.unlock();
    audio.setScene('menu');
    expect(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }).not.toThrow();
    audio.dispose();
  });
  it('plays every sfx and a dialogue blip without throwing', () => {
    const { ctx } = fakeCtx();
    const audio = new AudioManager({ createContext: () => ctx });
    for (const id of SFX_IDS) audio.playSfx(id);
    audio.playDialogueBlip();
    audio.playCue('purr');
    audio.dispose();
  });
});
