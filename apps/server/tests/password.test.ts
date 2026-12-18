import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { normalizeUsername, usernameSchema } from '../src/auth/username.js';

describe('password hashing', () => {
  it('uses argon2id and verifies correctly', async () => {
    const hash = await hashPassword('a long enough password');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(hash).not.toContain('a long enough password');
    expect(await verifyPassword(hash, 'a long enough password')).toBe(true);
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
    expect(await verifyPassword('not-a-hash', 'x')).toBe(false);
  });
});

describe('username', () => {
  it('normalizes and validates', () => {
    expect(normalizeUsername('  AbC_1 ')).toBe('abc_1');
    expect(usernameSchema.parse('  AbC_1 ')).toBe('abc_1');
    expect(usernameSchema.safeParse('ab').success).toBe(false);
    expect(usernameSchema.safeParse('has space').success).toBe(false);
    expect(usernameSchema.safeParse('x'.repeat(33)).success).toBe(false);
  });
});
