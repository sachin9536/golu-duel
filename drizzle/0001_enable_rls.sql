-- Defence in depth for Supabase: enable Row Level Security with NO policies on every table.
-- Supabase's auto-generated REST/GraphQL APIs (anon/authenticated roles) can then read nothing.
-- The Golu Duel server connects as the table owner, which bypasses RLS (no FORCE), so the app is
-- unaffected. On plain PostgreSQL (local Docker) this is equally harmless.
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "player_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "session" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "matches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "match_players" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "match_rounds" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "match_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "player_taunts" ENABLE ROW LEVEL SECURITY;
