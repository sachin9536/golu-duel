import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigserial,
  boolean,
  check,
  index,
  integer,
  json,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

const tz = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slot: smallint('slot').notNull().unique(),
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    isEnabled: boolean('is_enabled').notNull().default(true),
    createdAt: tz('created_at').notNull().defaultNow(),
    updatedAt: tz('updated_at'),
    lastLoginAt: tz('last_login_at'),
  },
  (t) => [
    check('users_slot_check', sql`${t.slot} in (1, 2)`),
    check('users_username_lower_check', sql`${t.username} = lower(${t.username})`),
    check('users_username_length_check', sql`char_length(${t.username}) between 3 and 32`),
    check('users_username_format_check', sql`${t.username} ~ '^[a-z0-9_]+$'`),
  ],
);

export const playerProfiles = pgTable(
  'player_profiles',
  {
    userId: uuid('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    displayName: text('display_name').notNull(),
    avatarId: text('avatar_id').notNull().default('default'),
    settingsJson: jsonb('settings_json').notNull().default({}),
  },
  (t) => [
    check(
      'player_profiles_display_name_check',
      sql`char_length(${t.displayName}) between 1 and 24`,
    ),
  ],
);

/** Table shape required by connect-pg-simple (created by migration, not by the store). */
export const session = pgTable(
  'session',
  {
    sid: varchar('sid').primaryKey().notNull(),
    sess: json('sess').notNull(),
    expire: timestamp('expire', { precision: 6 }).notNull(),
  },
  (t) => [index('IDX_session_expire').on(t.expire)],
);

export const matches = pgTable(
  'matches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    status: text('status').notNull(),
    playerOneId: uuid('player_one_id')
      .notNull()
      .references(() => users.id),
    playerTwoId: uuid('player_two_id').references(() => users.id),
    winnerId: uuid('winner_id').references(() => users.id),
    isDraw: boolean('is_draw').notNull().default(false),
    endReason: text('end_reason'),
    rulesVersion: text('rules_version').notNull(),
    /** Arena chosen by the server when the match was created; null for pre-2.0.0 matches. */
    arenaId: text('arena_id'),
    /** Creator-chosen options (rules 2.1.0): { mode, turnSeconds }. `{}` means defaults. */
    optionsJson: jsonb('options_json').notNull().default({}),
    currentRound: integer('current_round').notNull().default(0),
    stateVersion: integer('state_version').notNull().default(0),
    stateJson: jsonb('state_json'),
    rematchOf: uuid('rematch_of').references((): AnyPgColumn => matches.id),
    createdAt: tz('created_at').notNull().defaultNow(),
    startedAt: tz('started_at'),
    completedAt: tz('completed_at'),
  },
  (t) => [
    check(
      'matches_status_check',
      sql`${t.status} in ('setup', 'active', 'completed', 'abandoned')`,
    ),
    check(
      'matches_end_reason_check',
      sql`${t.endReason} is null or ${t.endReason} in ('knockout', 'draw', 'forfeit', 'cancelled')`,
    ),
    uniqueIndex('matches_one_open_idx')
      .on(sql`(true)`)
      .where(sql`${t.status} in ('setup', 'active')`),
    index('matches_status_idx').on(t.status),
    index('matches_completed_at_idx').on(t.completedAt),
  ],
);

export const matchPlayers = pgTable(
  'match_players',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    slot: smallint('slot').notNull(),
    characterId: text('character_id'),
    isReady: boolean('is_ready').notNull().default(false),
    rematchRequested: boolean('rematch_requested').notNull().default(false),
    finalHealth: integer('final_health'),
    damageDealt: integer('damage_dealt').notNull().default(0),
    damageReceived: integer('damage_received').notNull().default(0),
    actionCounts: jsonb('action_counts').notNull().default({}),
    /** Private spellbook picks (7 draft actions) saved during setup; null until chosen. */
    loadoutJson: jsonb('loadout_json'),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.slot] }),
    unique('match_players_match_user_unique').on(t.matchId, t.userId),
    check('match_players_slot_check', sql`${t.slot} in (1, 2)`),
  ],
);

export const matchRounds = pgTable(
  'match_rounds',
  {
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    roundNumber: integer('round_number').notNull(),
    phase: text('phase').notNull(),
    p1Action: jsonb('p1_action'),
    p2Action: jsonb('p2_action'),
    p1LockedAt: tz('p1_locked_at'),
    p2LockedAt: tz('p2_locked_at'),
    p1SubmissionId: text('p1_submission_id'),
    p2SubmissionId: text('p2_submission_id'),
    p1Taunted: boolean('p1_taunted').notNull().default(false),
    p2Taunted: boolean('p2_taunted').notNull().default(false),
    rngSeed: text('rng_seed').notNull(),
    rngDraws: jsonb('rng_draws'),
    stateBefore: jsonb('state_before').notNull(),
    stateAfter: jsonb('state_after'),
    createdAt: tz('created_at').notNull().defaultNow(),
    resolvedAt: tz('resolved_at'),
    /** Turn-timer deadline (rules 2.1.0); null when the match has no timer. */
    deadlineAt: tz('deadline_at'),
  },
  (t) => [
    primaryKey({ columns: [t.matchId, t.roundNumber] }),
    index('match_rounds_deadline_idx')
      .on(t.deadlineAt)
      .where(sql`${t.phase} = 'planning' and ${t.deadlineAt} is not null`),
    check('match_rounds_phase_check', sql`${t.phase} in ('planning', 'resolved')`),
  ],
);

export const matchEvents = pgTable(
  'match_events',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    matchId: uuid('match_id')
      .notNull()
      .references(() => matches.id, { onDelete: 'cascade' }),
    roundNumber: integer('round_number').notNull(),
    sequenceNumber: integer('sequence_number').notNull(),
    eventType: text('event_type').notNull(),
    payloadJson: jsonb('payload_json').notNull(),
    createdAt: tz('created_at').notNull().defaultNow(),
  },
  (t) => [
    unique('match_events_match_round_seq_unique').on(t.matchId, t.roundNumber, t.sequenceNumber),
    index('match_events_match_round_idx').on(t.matchId, t.roundNumber),
  ],
);

export const playerTaunts = pgTable(
  'player_taunts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    enabled: boolean('enabled').notNull().default(true),
    createdAt: tz('created_at').notNull().defaultNow(),
    updatedAt: tz('updated_at'),
  },
  (t) => [
    check('player_taunts_text_check', sql`char_length(${t.text}) between 1 and 100`),
    index('player_taunts_user_idx').on(t.userId),
  ],
);

export type UserRow = typeof users.$inferSelect;
