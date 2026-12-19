ALTER TABLE "match_players" ADD COLUMN "loadout_json" jsonb;--> statement-breakpoint
ALTER TABLE "match_rounds" ADD COLUMN "deadline_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "matches" ADD COLUMN "options_json" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE INDEX "match_rounds_deadline_idx" ON "match_rounds" USING btree ("deadline_at") WHERE "match_rounds"."phase" = 'planning' and "match_rounds"."deadline_at" is not null;