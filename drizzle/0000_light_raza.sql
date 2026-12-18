CREATE TABLE "match_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"match_id" uuid NOT NULL,
	"round_number" integer NOT NULL,
	"sequence_number" integer NOT NULL,
	"event_type" text NOT NULL,
	"payload_json" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "match_events_match_round_seq_unique" UNIQUE("match_id","round_number","sequence_number")
);
--> statement-breakpoint
CREATE TABLE "match_players" (
	"match_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"slot" smallint NOT NULL,
	"character_id" text,
	"is_ready" boolean DEFAULT false NOT NULL,
	"rematch_requested" boolean DEFAULT false NOT NULL,
	"final_health" integer,
	"damage_dealt" integer DEFAULT 0 NOT NULL,
	"damage_received" integer DEFAULT 0 NOT NULL,
	"action_counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "match_players_match_id_slot_pk" PRIMARY KEY("match_id","slot"),
	CONSTRAINT "match_players_match_user_unique" UNIQUE("match_id","user_id"),
	CONSTRAINT "match_players_slot_check" CHECK ("match_players"."slot" in (1, 2))
);
--> statement-breakpoint
CREATE TABLE "match_rounds" (
	"match_id" uuid NOT NULL,
	"round_number" integer NOT NULL,
	"phase" text NOT NULL,
	"p1_action" jsonb,
	"p2_action" jsonb,
	"p1_locked_at" timestamp with time zone,
	"p2_locked_at" timestamp with time zone,
	"p1_submission_id" text,
	"p2_submission_id" text,
	"p1_taunted" boolean DEFAULT false NOT NULL,
	"p2_taunted" boolean DEFAULT false NOT NULL,
	"rng_seed" text NOT NULL,
	"rng_draws" jsonb,
	"state_before" jsonb NOT NULL,
	"state_after" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "match_rounds_match_id_round_number_pk" PRIMARY KEY("match_id","round_number"),
	CONSTRAINT "match_rounds_phase_check" CHECK ("match_rounds"."phase" in ('planning', 'resolved'))
);
--> statement-breakpoint
CREATE TABLE "matches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"status" text NOT NULL,
	"player_one_id" uuid NOT NULL,
	"player_two_id" uuid,
	"winner_id" uuid,
	"is_draw" boolean DEFAULT false NOT NULL,
	"end_reason" text,
	"rules_version" text NOT NULL,
	"current_round" integer DEFAULT 0 NOT NULL,
	"state_version" integer DEFAULT 0 NOT NULL,
	"state_json" jsonb,
	"rematch_of" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "matches_status_check" CHECK ("matches"."status" in ('setup', 'active', 'completed', 'abandoned')),
	CONSTRAINT "matches_end_reason_check" CHECK ("matches"."end_reason" is null or "matches"."end_reason" in ('knockout', 'draw', 'forfeit', 'cancelled'))
);
--> statement-breakpoint
CREATE TABLE "player_profiles" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"avatar_id" text DEFAULT 'default' NOT NULL,
	"settings_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "player_profiles_display_name_check" CHECK (char_length("player_profiles"."display_name") between 1 and 24)
);
--> statement-breakpoint
CREATE TABLE "player_taunts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"text" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	CONSTRAINT "player_taunts_text_check" CHECK (char_length("player_taunts"."text") between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "session" (
	"sid" varchar PRIMARY KEY NOT NULL,
	"sess" json NOT NULL,
	"expire" timestamp (6) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slot" smallint NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "users_slot_unique" UNIQUE("slot"),
	CONSTRAINT "users_username_unique" UNIQUE("username"),
	CONSTRAINT "users_slot_check" CHECK ("users"."slot" in (1, 2)),
	CONSTRAINT "users_username_lower_check" CHECK ("users"."username" = lower("users"."username")),
	CONSTRAINT "users_username_length_check" CHECK (char_length("users"."username") between 3 and 32),
	CONSTRAINT "users_username_format_check" CHECK ("users"."username" ~ '^[a-z0-9_]+$')
);
--> statement-breakpoint
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_players" ADD CONSTRAINT "match_players_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "match_rounds" ADD CONSTRAINT "match_rounds_match_id_matches_id_fk" FOREIGN KEY ("match_id") REFERENCES "public"."matches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_player_one_id_users_id_fk" FOREIGN KEY ("player_one_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_player_two_id_users_id_fk" FOREIGN KEY ("player_two_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_winner_id_users_id_fk" FOREIGN KEY ("winner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matches" ADD CONSTRAINT "matches_rematch_of_matches_id_fk" FOREIGN KEY ("rematch_of") REFERENCES "public"."matches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_profiles" ADD CONSTRAINT "player_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_taunts" ADD CONSTRAINT "player_taunts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "match_events_match_round_idx" ON "match_events" USING btree ("match_id","round_number");--> statement-breakpoint
CREATE UNIQUE INDEX "matches_one_open_idx" ON "matches" USING btree ((true)) WHERE "matches"."status" in ('setup', 'active');--> statement-breakpoint
CREATE INDEX "matches_status_idx" ON "matches" USING btree ("status");--> statement-breakpoint
CREATE INDEX "matches_completed_at_idx" ON "matches" USING btree ("completed_at");--> statement-breakpoint
CREATE INDEX "player_taunts_user_idx" ON "player_taunts" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "IDX_session_expire" ON "session" USING btree ("expire");