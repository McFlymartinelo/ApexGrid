CREATE TYPE "public"."live_health" AS ENUM('OK', 'DEGRADED', 'BLOCKED');--> statement-breakpoint
ALTER TYPE "public"."session_status" ADD VALUE 'LIVE' BEFORE 'PROVISIONAL';--> statement-breakpoint
CREATE TABLE "live_league_ranks" (
	"league_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"prev_rank" integer,
	"updated_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "live_league_ranks_league_id_session_id_user_id_pk" PRIMARY KEY("league_id","session_id","user_id"),
	CONSTRAINT "live_league_ranks_rank_positive" CHECK ("live_league_ranks"."rank" > 0),
	CONSTRAINT "live_league_ranks_prev_rank_positive" CHECK ("live_league_ranks"."prev_rank" is null or "live_league_ranks"."prev_rank" > 0)
);
--> statement-breakpoint
CREATE TABLE "live_session_scores" (
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"live_points" integer NOT NULL,
	"updated_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "live_session_scores_user_id_session_id_pk" PRIMARY KEY("user_id","session_id"),
	CONSTRAINT "live_session_scores_points_positive" CHECK ("live_session_scores"."live_points" >= 0)
);
--> statement-breakpoint
CREATE TABLE "live_state" (
	"session_id" uuid PRIMARY KEY NOT NULL,
	"payload_json" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"health" "live_health" DEFAULT 'OK' NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "openf1_session_key" integer;--> statement-breakpoint
ALTER TABLE "live_league_ranks" ADD CONSTRAINT "live_league_ranks_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_league_ranks" ADD CONSTRAINT "live_league_ranks_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_league_ranks" ADD CONSTRAINT "live_league_ranks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_session_scores" ADD CONSTRAINT "live_session_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_session_scores" ADD CONSTRAINT "live_session_scores_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_state" ADD CONSTRAINT "live_state_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "live_league_ranks_league_session_idx" ON "live_league_ranks" USING btree ("league_id","session_id");--> statement-breakpoint
CREATE INDEX "live_league_ranks_user_idx" ON "live_league_ranks" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "live_session_scores_session_idx" ON "live_session_scores" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "live_session_scores_user_idx" ON "live_session_scores" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "live_state_updated_idx" ON "live_state" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_openf1_session_key_unique" ON "sessions" USING btree ("openf1_session_key");