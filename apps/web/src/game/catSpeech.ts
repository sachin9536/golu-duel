/**
 * Savita Billi's mini speech bubbles: the line table, which visual step prompts which line, and
 * the rate limiter (one bubble at a time, with a minimum gap). Purely cosmetic and text-only.
 */
import type { Side, VisualStep } from './choreography';

export type SpeechTrigger =
  | 'owner_frozen'
  | 'owner_countered'
  | 'owner_mana_stolen'
  | 'owner_overdrive'
  | 'owner_hesitate'
  | 'owner_hit_heavy'
  | 'owner_correct_read'
  | 'owner_wins'
  | 'owner_loses'
  | 'owner_stole_mana'
  | 'slash_landed'
  | 'slash_dodged'
  | 'slash_countered'
  | 'slash_reflected'
  | 'petted'
  | 'idle';

/** Every line the cats can say. Keep them short (bubbles are small) and tasteful. */
export const CAT_LINES: Readonly<Record<SpeechTrigger, readonly string[]>> = {
  owner_frozen: ['brrr!', 'c-c-cold!'],
  owner_countered: ['nice try 😼', 'tsk, rude'],
  owner_mana_stolen: ['my coins!', 'thief!!'],
  owner_overdrive: ['RAWR', 'RAWR!!'],
  owner_hesitate: ['...hello?', 'well??'],
  owner_hit_heavy: ['yowch!', 'ouchie!'],
  owner_correct_read: ['big brain', 'called it'],
  owner_wins: ['purrfect!', 'mrow! 🏆'],
  owner_loses: ['mrrp...', 'next time'],
  owner_stole_mana: ['mine now', 'ka-ching'],
  slash_landed: ['gotcha!', 'swipe!'],
  slash_dodged: ['hmph.', 'whoosh...'],
  slash_countered: ['bonk!', 'rude!'],
  slash_reflected: ['whoa!', 'boing!'],
  petted: ['prrr', 'purrr...', 'mrrp ♥'],
  idle: ['*yawn*', 'mew?', 'zzz...'],
};

/** Triggers that may break the usual quiet period (but never overlap a bubble that is showing). */
const HIGH_PRIORITY: ReadonlySet<SpeechTrigger> = new Set([
  'owner_wins',
  'owner_loses',
  'owner_overdrive',
  'petted',
]);

export interface SpeechCue {
  side: Side;
  trigger: SpeechTrigger;
}

const other = (s: Side): Side => (s === 'left' ? 'right' : 'left');

/** Which cats want to say something at this step, most important first. */
export function speechCuesForStep(step: VisualStep): SpeechCue[] {
  switch (step.kind) {
    case 'status':
      return step.applied && step.status === 'frozen'
        ? [{ side: step.side, trigger: 'owner_frozen' }]
        : [];
    case 'counter':
      return [{ side: step.cancelledSide, trigger: 'owner_countered' }];
    case 'coins':
      return [
        { side: step.from, trigger: 'owner_mana_stolen' },
        { side: step.to, trigger: 'owner_stole_mana' },
      ];
    case 'overdrive':
      return [{ side: step.side, trigger: 'owner_overdrive' }];
    case 'hesitate':
      return [{ side: step.side, trigger: 'owner_hesitate' }];
    case 'hit':
      return step.heavy && step.healthDamage > 0
        ? [{ side: step.side, trigger: 'owner_hit_heavy' }]
        : [];
    case 'prediction':
      return step.correct && !step.decoyed
        ? [{ side: step.side, trigger: 'owner_correct_read' }]
        : [];
    case 'victory':
      return [
        { side: step.side, trigger: 'owner_wins' },
        { side: other(step.side), trigger: 'owner_loses' },
      ];
    case 'billi':
      return step.slash ? [{ side: step.side, trigger: `slash_${step.slash}` }] : [];
    default:
      return [];
  }
}

export function isHighPriority(trigger: SpeechTrigger): boolean {
  return HIGH_PRIORITY.has(trigger);
}

/** Deterministic line choice: the n-th time a trigger fires it uses the n-th line (wrapping). */
export function pickLine(trigger: SpeechTrigger, n: number): string {
  const lines = CAT_LINES[trigger];
  return lines[((n % lines.length) + lines.length) % lines.length] ?? '';
}

export const SPEECH_HOLD_MS = 2300;
export const SPEECH_MIN_GAP_MS = 5000;
export const SPEECH_HIGH_GAP_MS = 1200;
export const SPEECH_SAME_TRIGGER_MS = 15_000;

/** One bubble at a time, spaced out, and the same remark is not repeated over and over. */
export class SpeechGate {
  private activeUntil = -Infinity;
  private lastStart = -Infinity;
  private readonly lastByTrigger = new Map<SpeechTrigger, number>();
  private readonly counts = new Map<SpeechTrigger, number>();

  /** Returns the line to show, or null when the cats should stay quiet right now. */
  request(trigger: SpeechTrigger, nowMs: number): string | null {
    if (nowMs < this.activeUntil) return null;
    const gap = isHighPriority(trigger) ? SPEECH_HIGH_GAP_MS : SPEECH_MIN_GAP_MS;
    if (nowMs - this.lastStart < gap) return null;
    const last = this.lastByTrigger.get(trigger);
    if (trigger !== 'petted' && last !== undefined && nowMs - last < SPEECH_SAME_TRIGGER_MS)
      return null;
    const n = this.counts.get(trigger) ?? 0;
    this.counts.set(trigger, n + 1);
    this.lastByTrigger.set(trigger, nowMs);
    this.lastStart = nowMs;
    this.activeUntil = nowMs + SPEECH_HOLD_MS;
    return pickLine(trigger, n);
  }

  /** Is a bubble still on screen? */
  busy(nowMs: number): boolean {
    return nowMs < this.activeUntil;
  }
}
