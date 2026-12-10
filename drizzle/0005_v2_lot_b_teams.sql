CREATE TABLE "league_team_members" (
	"team_id" uuid NOT NULL,
	"league_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	CONSTRAINT "league_team_members_team_id_user_id_pk" PRIMARY KEY("team_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "league_teams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"league_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "league_teams_name_length" CHECK (char_length("league_teams"."name") between 1 and 48)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "league_teams_id_league_unique" ON "league_teams" USING btree ("id","league_id");--> statement-breakpoint
ALTER TABLE "league_team_members" ADD CONSTRAINT "league_team_members_team_fk" FOREIGN KEY ("team_id","league_id") REFERENCES "public"."league_teams"("id","league_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_team_members" ADD CONSTRAINT "league_team_members_member_fk" FOREIGN KEY ("league_id","user_id") REFERENCES "public"."league_members"("league_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_teams" ADD CONSTRAINT "league_teams_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "league_team_members_league_user_unique" ON "league_team_members" USING btree ("league_id","user_id");--> statement-breakpoint
CREATE INDEX "league_team_members_team_idx" ON "league_team_members" USING btree ("team_id");--> statement-breakpoint
CREATE INDEX "league_team_members_user_idx" ON "league_team_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "league_teams_league_name_unique" ON "league_teams" USING btree ("league_id","name");--> statement-breakpoint
CREATE INDEX "league_teams_league_idx" ON "league_teams" USING btree ("league_id");