CREATE TYPE "public"."season_pick_kind" AS ENUM('DRIVER_CHAMPION', 'CONSTRUCTOR_CHAMPION');--> statement-breakpoint
CREATE TABLE "season_picks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"kind" "season_pick_kind" NOT NULL,
	"choice" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "season_picks_choice_length" CHECK (char_length("season_picks"."choice") between 1 and 64)
);
--> statement-breakpoint
ALTER TABLE "season_picks" ADD CONSTRAINT "season_picks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_picks" ADD CONSTRAINT "season_picks_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "season_picks_user_season_kind_unique" ON "season_picks" USING btree ("user_id","season_id","kind");--> statement-breakpoint
CREATE INDEX "season_picks_season_idx" ON "season_picks" USING btree ("season_id");