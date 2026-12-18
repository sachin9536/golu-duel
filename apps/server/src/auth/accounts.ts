import { eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { playerProfiles, users } from '../db/schema.js';
import { hashPassword, passwordPolicyError } from './password.js';
import { usernameSchema } from './username.js';

export type AccountErrorCode =
  | 'invalid_slot'
  | 'invalid_username'
  | 'invalid_display_name'
  | 'weak_password'
  | 'slot_occupied'
  | 'username_taken'
  | 'not_found';

export class AccountError extends Error {
  constructor(
    public readonly code: AccountErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AccountError';
  }
}

export interface AccountSummary {
  slot: number;
  username: string;
  displayName: string | null;
  isEnabled: boolean;
  lastLoginAt: Date | null;
}

export interface ProvisionInput {
  slot: number;
  username: string;
  displayName: string;
  password: string;
  /** Must be true to replace an existing account in the slot. */
  replaceExisting?: boolean;
  /**
   * Skips the password-strength policy. ONLY for the local dev seed (scripts/seed-dev.ts), which
   * refuses to run in production or against a non-local database. Never set this elsewhere.
   */
  allowWeakPassword?: boolean;
}

function parseUsername(input: string): string {
  const parsed = usernameSchema.safeParse(input);
  if (!parsed.success) {
    throw new AccountError('invalid_username', 'Username must be 3-32 characters of a-z, 0-9, _');
  }
  return parsed.data;
}

function parseDisplayName(input: string): string {
  const name = input.trim();
  if (name.length < 1 || name.length > 24) {
    throw new AccountError('invalid_display_name', 'Display name must be 1-24 characters');
  }
  return name;
}

function checkPassword(password: string): void {
  const problem = passwordPolicyError(password);
  if (problem) throw new AccountError('weak_password', problem);
}

async function deleteSessionsFor(db: Pick<Db, 'execute'>, userId: string): Promise<void> {
  await db.execute(sql`delete from session where sess::jsonb ->> 'userId' = ${userId}`);
}

export async function listAccounts(db: Db): Promise<AccountSummary[]> {
  return db
    .select({
      slot: users.slot,
      username: users.username,
      displayName: playerProfiles.displayName,
      isEnabled: users.isEnabled,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .leftJoin(playerProfiles, eq(playerProfiles.userId, users.id))
    .orderBy(users.slot);
}

export async function provisionAccount(db: Db, input: ProvisionInput): Promise<void> {
  if (input.slot !== 1 && input.slot !== 2) {
    throw new AccountError('invalid_slot', 'Slot must be 1 or 2');
  }
  const username = parseUsername(input.username);
  const displayName = parseDisplayName(input.displayName);
  if (input.allowWeakPassword !== true) checkPassword(input.password);
  const passwordHash = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(users).where(eq(users.slot, input.slot)).limit(1);
    if (existing && input.replaceExisting !== true) {
      throw new AccountError('slot_occupied', `Slot ${input.slot} is already provisioned`);
    }
    const [clash] = await tx.select().from(users).where(eq(users.username, username)).limit(1);
    if (clash && clash.id !== existing?.id) {
      throw new AccountError('username_taken', 'That username is already used by the other slot');
    }
    let userId: string;
    if (existing) {
      userId = existing.id;
      await tx
        .update(users)
        .set({ username, passwordHash, isEnabled: true, updatedAt: new Date() })
        .where(eq(users.id, userId));
      await deleteSessionsFor(tx, userId);
    } else {
      const [created] = await tx
        .insert(users)
        .values({ slot: input.slot, username, passwordHash })
        .returning({ id: users.id });
      if (!created) throw new Error('Failed to create user');
      userId = created.id;
    }
    await tx
      .insert(playerProfiles)
      .values({ userId, displayName })
      .onConflictDoUpdate({ target: playerProfiles.userId, set: { displayName } });
  });
}

async function findByUsername(db: Db, usernameInput: string) {
  const username = parseUsername(usernameInput);
  const [user] = await db.select().from(users).where(eq(users.username, username)).limit(1);
  if (!user) throw new AccountError('not_found', `No account named "${username}"`);
  return user;
}

export async function setPassword(db: Db, usernameInput: string, password: string): Promise<void> {
  checkPassword(password);
  const user = await findByUsername(db, usernameInput);
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    await deleteSessionsFor(tx, user.id);
  });
}

export async function setEnabled(db: Db, usernameInput: string, enabled: boolean): Promise<void> {
  const user = await findByUsername(db, usernameInput);
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ isEnabled: enabled, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    if (!enabled) await deleteSessionsFor(tx, user.id);
  });
}

export async function renameDisplay(
  db: Db,
  usernameInput: string,
  displayNameInput: string,
): Promise<void> {
  const displayName = parseDisplayName(displayNameInput);
  const user = await findByUsername(db, usernameInput);
  await db
    .insert(playerProfiles)
    .values({ userId: user.id, displayName })
    .onConflictDoUpdate({ target: playerProfiles.userId, set: { displayName } });
}
