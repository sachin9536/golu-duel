import type { RandomSource } from './types.js';

/** cyrb128 string hash → four 32-bit seeds. */
function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4;
  h2 ^= h1;
  h3 ^= h1;
  h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

function assertBound(maxExclusive: number): void {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new RangeError(`maxExclusive must be a positive integer, got ${maxExclusive}`);
  }
}

/** Deterministic PRNG (sfc32 seeded by cyrb128(seed)). Same seed → same sequence. */
export function createSeededRandom(seed: string): RandomSource {
  let [a, b, c, d] = cyrb128(seed);
  const next32 = (): number => {
    a >>>= 0;
    b >>>= 0;
    c >>>= 0;
    d >>>= 0;
    let t = (a + b) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    d = (d + 1) | 0;
    t = (t + d) | 0;
    c = (c + t) | 0;
    return t >>> 0;
  };
  return {
    nextInt(maxExclusive: number): number {
      assertBound(maxExclusive);
      // Rejection sampling avoids modulo bias.
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      for (;;) {
        const v = next32();
        if (v < limit) return v % maxExclusive;
      }
    },
  };
}

/** Wraps a source and records every value it returns (for audit/replay). */
export function createRecordingRandom(inner: RandomSource): RandomSource & { draws: number[] } {
  const draws: number[] = [];
  return {
    draws,
    nextInt(maxExclusive: number): number {
      const v = inner.nextInt(maxExclusive);
      draws.push(v);
      return v;
    },
  };
}

/** Test helper / replay: returns the scripted values in order. */
export function createScriptedRandom(values: readonly number[]): RandomSource {
  let i = 0;
  return {
    nextInt(maxExclusive: number): number {
      assertBound(maxExclusive);
      const v = values[i];
      if (v === undefined) throw new RangeError('Scripted random source exhausted');
      if (!Number.isInteger(v) || v < 0 || v >= maxExclusive) {
        throw new RangeError(`Scripted value ${v} out of range [0, ${maxExclusive})`);
      }
      i++;
      return v;
    },
  };
}
