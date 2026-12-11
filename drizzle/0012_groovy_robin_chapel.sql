CREATE TABLE "driver_season_stats" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"driver_external_id" text NOT NULL,
	"season_year" integer NOT NULL,
	"constructor_id" text,
	"team_name" text NOT NULL,
	"team_color_hex" text NOT NULL,
	"position" integer NOT NULL,
	"points" numeric(7, 2) NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_season_stats_year_range" CHECK ("driver_season_stats"."season_year" between 1950 and 2100),
	CONSTRAINT "driver_season_stats_position_positive" CHECK ("driver_season_stats"."position" > 0),
	CONSTRAINT "driver_season_stats_points_positive" CHECK ("driver_season_stats"."points" >= 0),
	CONSTRAINT "driver_season_stats_wins_positive" CHECK ("driver_season_stats"."wins" >= 0),
	CONSTRAINT "driver_season_stats_team_color_hex" CHECK ("driver_season_stats"."team_color_hex" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
ALTER TABLE "drivers" ADD COLUMN "nationality" text;--> statement-breakpoint
CREATE UNIQUE INDEX "driver_season_stats_driver_season_unique" ON "driver_season_stats" USING btree ("driver_external_id","season_year");--> statement-breakpoint
CREATE INDEX "driver_season_stats_driver_idx" ON "driver_season_stats" USING btree ("driver_external_id");