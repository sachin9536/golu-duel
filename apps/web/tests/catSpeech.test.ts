import { describe, expect, it } from 'vitest';
import {
  CAT_LINES,
  SPEECH_HIGH_GAP_MS,
  SPEECH_HOLD_MS,
  SPEECH_MIN_GAP_MS,
  SPEECH_SAME_TRIGGER_MS,
  SpeechGate,
  pickLine,
  speechCuesForStep,
} from '../src/game/catSpeech';

describe('cat speech table', () => {
  it('has short, text-only, non-empty lines for every trigger', () => {
    for (const [trigger, lines] of Object.entries(CAT_LINES)) {
      expect(lines.length, trigger).toBeGreaterThan(0);
      for (const l of lines) {
        expect(l.length, `${trigger}: ${l}`).toBeGreaterThan(0);
        expect(l.length, `${trigger}: ${l}`).toBeLessThanOrEqual(14);
      }
    }
  });

  it('contains the headline lines', () => {
    expect(CAT_LINES.owner_frozen).toContain('brrr!');
    expect(CAT_LINES.owner_countered).toContain('nice try 😼');
    expect(CAT_LINES.owner_mana_stolen).toContain('my coins!');
    expect(CAT_LINES.owner_overdrive).toContain('RAWR');
    expect(CAT_LINES.owner_hesitate).toContain('...hello?');
  });

  it('never calls the cat plain "Billi" in a player-facing line', () => {
    for (const lines of Object.values(CAT_LINES))
      for (const l of lines) expect(l).not.toMatch(/\bBilli\b/);
  });

  it('pickLine cycles deterministically', () => {
    expect(pickLine('petted', 0)).toBe(CAT_LINES.petted[0]);
    expect(pickLine('petted', 3)).toBe(CAT_LINES.petted[0]);
    expect(pickLine('owner_frozen', 1)).toBe('c-c-cold!');
    expect(pickLine('owner_frozen', -1)).toBe('c-c-cold!');
  });
});

describe('speech cues', () => {
  it('maps steps onto the owning cat', () => {
    expect(
      speechCuesForStep({ kind: 'status', side: 'right', status: 'frozen', applied: true }),
    ).toEqual([{ side: 'right', trigger: 'owner_frozen' }]);
    expect(
      speechCuesForStep({ kind: 'status', side: 'right', status: 'burning', applied: true }),
    ).toEqual([]);
    expect(speechCuesForStep({ kind: 'counter', side: 'right', cancelledSide: 'left' })).toEqual([
      { side: 'left', trigger: 'owner_countered' },
    ]);
    expect(speechCuesForStep({ kind: 'coins', from: 'left', to: 'right', amount: 2 })).toEqual([
      { side: 'left', trigger: 'owner_mana_stolen' },
      { side: 'right', trigger: 'owner_stole_mana' },
    ]);
    expect(speechCuesForStep({ kind: 'overdrive', side: 'left' })).toEqual([
      { side: 'left', trigger: 'owner_overdrive' },
    ]);
    expect(speechCuesForStep({ kind: 'hesitate', side: 'right' })).toEqual([
      { side: 'right', trigger: 'owner_hesitate' },
    ]);
    expect(
      speechCuesForStep({ kind: 'prediction', side: 'left', correct: true, decoyed: false }),
    ).toEqual([{ side: 'left', trigger: 'owner_correct_read' }]);
    expect(
      speechCuesForStep({ kind: 'prediction', side: 'left', correct: true, decoyed: true }),
    ).toEqual([]);
    expect(speechCuesForStep({ kind: 'billi', side: 'left', slash: 'reflected' })).toEqual([
      { side: 'left', trigger: 'slash_reflected' },
    ]);
    expect(speechCuesForStep({ kind: 'billi', side: 'left' })).toEqual([]);
    expect(speechCuesForStep({ kind: 'victory', side: 'left' })).toEqual([
      { side: 'left', trigger: 'owner_wins' },
      { side: 'right', trigger: 'owner_loses' },
    ]);
  });

  it('only heavy damaging hits make the cat yelp', () => {
    const hit = {
      kind: 'hit',
      side: 'left',
      healthDamage: 22,
      absorbed: 0,
      big: false,
      element: 'fire',
      superEffective: false,
    } as const;
    expect(speechCuesForStep(hit)).toEqual([]);
    expect(speechCuesForStep({ ...hit, heavy: true })).toEqual([
      { side: 'left', trigger: 'owner_hit_heavy' },
    ]);
    expect(speechCuesForStep({ ...hit, heavy: true, healthDamage: 0 })).toEqual([]);
  });
});

describe('SpeechGate', () => {
  it('lets only one bubble show at a time', () => {
    const g = new SpeechGate();
    expect(g.request('owner_frozen', 0)).toBe('brrr!');
    expect(g.busy(100)).toBe(true);
    expect(g.request('owner_hesitate', 100)).toBeNull();
    expect(g.busy(SPEECH_HOLD_MS)).toBe(false);
  });

  it('spaces ordinary remarks out, but lets high-priority ones through sooner', () => {
    const g = new SpeechGate();
    g.request('owner_frozen', 0);
    const t = SPEECH_HOLD_MS + 10;
    expect(SPEECH_HIGH_GAP_MS).toBeLessThan(t);
    expect(t).toBeLessThan(SPEECH_MIN_GAP_MS);
    // the bubble is gone, but an ordinary remark must still wait for the quiet period
    expect(g.request('owner_hesitate', t)).toBeNull();
    expect(g.request('owner_overdrive', t)).toBe('RAWR');
    expect(g.request('owner_hesitate', t + SPEECH_HOLD_MS + 10)).toBeNull();
    expect(g.request('owner_hesitate', t + SPEECH_MIN_GAP_MS)).toBe('...hello?');
  });

  it('does not repeat the same remark within a while, and rotates lines', () => {
    const g = new SpeechGate();
    expect(g.request('owner_frozen', 0)).toBe('brrr!');
    expect(g.request('owner_frozen', SPEECH_MIN_GAP_MS + 1)).toBeNull();
    expect(g.request('owner_frozen', SPEECH_SAME_TRIGGER_MS + 1)).toBe('c-c-cold!');
  });

  it('petting is always answered (once the previous bubble is gone)', () => {
    const g = new SpeechGate();
    let t = 0;
    const seen: Array<string | null> = [];
    for (let i = 0; i < 4; i += 1) {
      seen.push(g.request('petted', t));
      t += SPEECH_HOLD_MS + SPEECH_HIGH_GAP_MS;
    }
    expect(seen.every((x) => x !== null)).toBe(true);
    expect(new Set(seen).size).toBeGreaterThan(1);
  });
});
