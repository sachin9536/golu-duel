import { z } from 'zod';

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase();
}

/** Accepts raw input, normalizes (trim + lowercase) and validates 3..32 of [a-z0-9_]. */
export const usernameSchema = z
  .string()
  .transform(normalizeUsername)
  .pipe(
    z
      .string()
      .min(3)
      .max(32)
      .regex(/^[a-z0-9_]+$/),
  );
