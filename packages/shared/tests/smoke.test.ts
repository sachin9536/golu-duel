import { describe, expect, it } from 'vitest';
import { APP_NAME } from '@golu/shared';

describe('shared package', () => {
  it('exposes the app name', () => {
    expect(APP_NAME).toBe('Golu Duel');
  });
});
