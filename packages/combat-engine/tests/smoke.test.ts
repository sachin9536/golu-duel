import { describe, expect, it } from 'vitest';
import { RULES_VERSION } from '@golu/combat-engine';

describe('combat-engine package', () => {
  it('exposes the rules version', () => {
    expect(RULES_VERSION).toBe('2.2.0');
  });
});
