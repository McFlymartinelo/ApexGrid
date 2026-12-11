CREATE TABLE "constructor_season_stats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"constructor_external_id" text NOT NULL,
	"season_year" integer NOT NULL,
	"team_name" text NOT NULL,
	"team_color_hex" text NOT NULL,
	"position" integer NOT NULL,
	"points" numeric(7, 2) NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "constructor_season_stats_year_range" CHECK ("constructor_season_stats"."season_year" between 1950 and 2100),
	CONSTRAINT "constructor_season_stats_position_positive" CHECK ("constructor_season_stats"."position" > 0),
	CONSTRAINT "constructor_season_stats_points_positive" CHECK ("constructor_season_stats"."points" >= 0),
	CONSTRAINT "constructor_season_stats_wins_positive" CHECK ("constructor_season_stats"."wins" >= 0),
	CONSTRAINT "constructor_season_stats_team_color_hex" CHECK ("constructor_season_stats"."team_color_hex" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "constructor_season_stats_team_season_unique" ON "constructor_season_stats" USING btree ("constructor_external_id","season_year");--> statement-breakpoint
CREATE INDEX "constructor_season_stats_team_idx" ON "constructor_season_stats" USING btree ("constructor_external_id");