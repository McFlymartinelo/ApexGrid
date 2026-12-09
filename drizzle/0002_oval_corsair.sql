CREATE TYPE "public"."award_status" AS ENUM('PROVISIONAL', 'FINAL');--> statement-breakpoint
CREATE TYPE "public"."badge_type" AS ENUM('LE_NEZ_CREUX', 'LE_CHAT_NOIR', 'L_ETERNEL_SECOND');--> statement-breakpoint
CREATE TYPE "public"."joker_type" AS ENUM('DRS_DOUBLE', 'UNDERCUT_LATE_SWAP', 'SUPER_SOFT_DNF_SHIELD');--> statement-breakpoint
CREATE TYPE "public"."prediction_change_source" AS ENUM('JOKER_SWAP', 'ADMIN');--> statement-breakpoint
CREATE TYPE "public"."score_adjustment_reason" AS ENUM('RESULT_CHANGE', 'STREAK_CASCADE', 'ADMIN_REOPEN');--> statement-breakpoint
CREATE TABLE "league_awards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"league_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"badge_type" "badge_type" NOT NULL,
	"user_id" uuid NOT NULL,
	"value_json" jsonb NOT NULL,
	"status" "award_status" NOT NULL,
	"awarded_at_utc" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_log" (
	"user_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ref" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notification_log_user_id_kind_ref_pk" PRIMARY KEY("user_id","kind","ref")
);
--> statement-breakpoint
CREATE TABLE "prediction_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"prediction_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"source" "prediction_change_source" NOT NULL,
	"before_json" jsonb NOT NULL,
	"after_json" jsonb NOT NULL,
	"created_at_utc" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "score_adjustments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"old_points" integer NOT NULL,
	"new_points" integer NOT NULL,
	"delta" integer NOT NULL,
	"reason" "score_adjustment_reason" NOT NULL,
	"results_hash" text NOT NULL,
	"created_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "score_adjustments_delta_consistent" CHECK ("score_adjustments"."delta" = "score_adjustments"."new_points" - "score_adjustments"."old_points")
);
--> statement-breakpoint
CREATE TABLE "season_jokers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"type" "joker_type" NOT NULL,
	"used_on_session_id" uuid,
	"activated_at_utc" timestamp with time zone,
	"payload_json" jsonb,
	CONSTRAINT "season_jokers_activation_parity" CHECK (("season_jokers"."used_on_session_id" is null) = ("season_jokers"."activated_at_utc" is null))
);
--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "reveal_at_utc" timestamp with time zone;--> statement-breakpoint
UPDATE "sessions"
SET "reveal_at_utc" = CASE
  WHEN "type" = 'RACE'
    THEN LEAST(GREATEST("starts_at_utc" - interval '5 minutes', "lock_at_utc"), "starts_at_utc")
  ELSE "lock_at_utc"
END;--> statement-breakpoint
ALTER TABLE "sessions" ALTER COLUMN "reveal_at_utc" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "league_awards" ADD CONSTRAINT "league_awards_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_awards" ADD CONSTRAINT "league_awards_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_awards" ADD CONSTRAINT "league_awards_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_log" ADD CONSTRAINT "notification_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_changes" ADD CONSTRAINT "prediction_changes_prediction_id_predictions_id_fk" FOREIGN KEY ("prediction_id") REFERENCES "public"."predictions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_changes" ADD CONSTRAINT "prediction_changes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prediction_changes" ADD CONSTRAINT "prediction_changes_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "score_adjustments" ADD CONSTRAINT "score_adjustments_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_jokers" ADD CONSTRAINT "season_jokers_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_jokers" ADD CONSTRAINT "season_jokers_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "season_jokers" ADD CONSTRAINT "season_jokers_used_on_session_id_sessions_id_fk" FOREIGN KEY ("used_on_session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "league_awards_unique" ON "league_awards" USING btree ("league_id","session_id","badge_type","user_id");--> statement-breakpoint
CREATE INDEX "league_awards_session_idx" ON "league_awards" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "league_awards_user_idx" ON "league_awards" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "notification_log_sent_idx" ON "notification_log" USING btree ("sent_at");--> statement-breakpoint
CREATE INDEX "prediction_changes_prediction_idx" ON "prediction_changes" USING btree ("prediction_id");--> statement-breakpoint
CREATE INDEX "prediction_changes_session_idx" ON "prediction_changes" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "prediction_changes_user_idx" ON "prediction_changes" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "score_adjustments_user_session_idx" ON "score_adjustments" USING btree ("user_id","session_id");--> statement-breakpoint
CREATE INDEX "score_adjustments_session_idx" ON "score_adjustments" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "season_jokers_user_season_type_unique" ON "season_jokers" USING btree ("user_id","season_id","type");--> statement-breakpoint
CREATE UNIQUE INDEX "season_jokers_one_per_session_idx" ON "season_jokers" USING btree ("user_id","used_on_session_id") WHERE "season_jokers"."used_on_session_id" is not null;--> statement-breakpoint
CREATE INDEX "season_jokers_user_season_idx" ON "season_jokers" USING btree ("user_id","season_id");--> statement-breakpoint
CREATE INDEX "season_jokers_session_idx" ON "season_jokers" USING btree ("used_on_session_id");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_reveal_after_lock" CHECK ("sessions"."reveal_at_utc" >= "sessions"."lock_at_utc");--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_reveal_before_start" CHECK ("sessions"."reveal_at_utc" <= "sessions"."starts_at_utc");