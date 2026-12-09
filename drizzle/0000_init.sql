CREATE TYPE "public"."result_source" AS ENUM('JOLPICA', 'MANUAL');--> statement-breakpoint
CREATE TYPE "public"."score_status" AS ENUM('PROVISIONAL', 'FINAL');--> statement-breakpoint
CREATE TYPE "public"."session_status" AS ENUM('OPEN', 'LOCKED', 'PROVISIONAL', 'FINAL');--> statement-breakpoint
CREATE TYPE "public"."session_type" AS ENUM('QUALIFYING', 'SPRINT', 'RACE');--> statement-breakpoint
CREATE TABLE "auth_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"email" text NOT NULL,
	"code_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "driver_odds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"driver_id" uuid NOT NULL,
	"podium_odd" numeric(5, 2) NOT NULL,
	"pole_odd" numeric(5, 2) NOT NULL,
	"fastest_lap_odd" numeric(5, 2) NOT NULL,
	"dnf_odd" numeric(5, 2) NOT NULL,
	CONSTRAINT "driver_odds_podium_range" CHECK ("driver_odds"."podium_odd" between 1.25 and 15.00),
	CONSTRAINT "driver_odds_pole_range" CHECK ("driver_odds"."pole_odd" between 1.25 and 15.00),
	CONSTRAINT "driver_odds_fastest_lap_range" CHECK ("driver_odds"."fastest_lap_odd" between 1.25 and 15.00),
	CONSTRAINT "driver_odds_dnf_range" CHECK ("driver_odds"."dnf_odd" between 1.25 and 15.00)
);
--> statement-breakpoint
CREATE TABLE "drivers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"code" text NOT NULL,
	"number" integer,
	"full_name" text NOT NULL,
	"team_name" text NOT NULL,
	"team_color_hex" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "drivers_code_length" CHECK (char_length("drivers"."code") = 3),
	CONSTRAINT "drivers_number_range" CHECK ("drivers"."number" is null or ("drivers"."number" between 1 and 99)),
	CONSTRAINT "drivers_team_color_hex" CHECK ("drivers"."team_color_hex" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "grands_prix" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"round" integer NOT NULL,
	"name" text NOT NULL,
	"circuit_name" text NOT NULL,
	"country" text NOT NULL,
	"timezone" text NOT NULL,
	"starts_at_utc" timestamp with time zone NOT NULL,
	"ends_at_utc" timestamp with time zone NOT NULL,
	CONSTRAINT "grands_prix_round_positive" CHECK ("grands_prix"."round" > 0),
	CONSTRAINT "grands_prix_time_order" CHECK ("grands_prix"."ends_at_utc" > "grands_prix"."starts_at_utc")
);
--> statement-breakpoint
CREATE TABLE "league_members" (
	"league_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"joined_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "league_members_league_id_user_id_pk" PRIMARY KEY("league_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "leagues" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"season_id" uuid NOT NULL,
	"name" text NOT NULL,
	"invite_code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "leagues_name_length" CHECK (char_length("leagues"."name") between 1 and 60),
	CONSTRAINT "leagues_invite_code_format" CHECK ("leagues"."invite_code" ~ '^[A-Z0-9]{8}$')
);
--> statement-breakpoint
CREATE TABLE "predictions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"p1_driver_id" uuid NOT NULL,
	"p2_driver_id" uuid NOT NULL,
	"p3_driver_id" uuid NOT NULL,
	"pole_driver_id" uuid,
	"fastest_lap_driver_id" uuid,
	"dnf_driver_id" uuid,
	"submitted_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "predictions_podium_distinct" CHECK ("predictions"."p1_driver_id" <> "predictions"."p2_driver_id" and "predictions"."p2_driver_id" <> "predictions"."p3_driver_id" and "predictions"."p1_driver_id" <> "predictions"."p3_driver_id")
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start"),
	CONSTRAINT "rate_limits_count_positive" CHECK ("rate_limits"."count" >= 0)
);
--> statement-breakpoint
CREATE TABLE "reminder_log" (
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reminder_log_user_id_session_id_pk" PRIMARY KEY("user_id","session_id")
);
--> statement-breakpoint
CREATE TABLE "seasons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"year" integer NOT NULL,
	"is_active" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_results" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"payload_json" jsonb NOT NULL,
	"results_hash" text NOT NULL,
	"source" "result_source" NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "session_scores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"points_awarded" integer NOT NULL,
	"breakdown_json" jsonb NOT NULL,
	"status" "score_status" NOT NULL,
	"calculated_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_scores_points_positive" CHECK ("session_scores"."points_awarded" >= 0)
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"grand_prix_id" uuid NOT NULL,
	"type" "session_type" NOT NULL,
	"starts_at_utc" timestamp with time zone NOT NULL,
	"ends_at_utc" timestamp with time zone NOT NULL,
	"lock_at_utc" timestamp with time zone NOT NULL,
	"status" "session_status" NOT NULL,
	"odds_published_at" timestamp with time zone,
	"results_fetched_at" timestamp with time zone,
	CONSTRAINT "sessions_time_order" CHECK ("sessions"."ends_at_utc" > "sessions"."starts_at_utc"),
	CONSTRAINT "sessions_lock_before_start" CHECK ("sessions"."lock_at_utc" <= "sessions"."starts_at_utc")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"display_name" text NOT NULL,
	"avatar_seed" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_lowercase" CHECK ("users"."email" = lower("users"."email"))
);
--> statement-breakpoint
ALTER TABLE "auth_challenges" ADD CONSTRAINT "auth_challenges_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_odds" ADD CONSTRAINT "driver_odds_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_odds" ADD CONSTRAINT "driver_odds_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "grands_prix" ADD CONSTRAINT "grands_prix_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_members" ADD CONSTRAINT "league_members_league_id_leagues_id_fk" FOREIGN KEY ("league_id") REFERENCES "public"."leagues"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "league_members" ADD CONSTRAINT "league_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leagues" ADD CONSTRAINT "leagues_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leagues" ADD CONSTRAINT "leagues_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p1_driver_id_drivers_id_fk" FOREIGN KEY ("p1_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p2_driver_id_drivers_id_fk" FOREIGN KEY ("p2_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p3_driver_id_drivers_id_fk" FOREIGN KEY ("p3_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_pole_driver_id_drivers_id_fk" FOREIGN KEY ("pole_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_fastest_lap_driver_id_drivers_id_fk" FOREIGN KEY ("fastest_lap_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_dnf_driver_id_drivers_id_fk" FOREIGN KEY ("dnf_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reminder_log" ADD CONSTRAINT "reminder_log_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_results" ADD CONSTRAINT "session_results_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_scores" ADD CONSTRAINT "session_scores_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_scores" ADD CONSTRAINT "session_scores_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_grand_prix_id_grands_prix_id_fk" FOREIGN KEY ("grand_prix_id") REFERENCES "public"."grands_prix"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auth_challenges_email_created_idx" ON "auth_challenges" USING btree ("email","created_at");--> statement-breakpoint
CREATE INDEX "auth_challenges_expires_idx" ON "auth_challenges" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "driver_odds_session_driver_unique" ON "driver_odds" USING btree ("session_id","driver_id");--> statement-breakpoint
CREATE INDEX "driver_odds_session_idx" ON "driver_odds" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "drivers_season_external_unique" ON "drivers" USING btree ("season_id","external_id");--> statement-breakpoint
CREATE INDEX "drivers_season_active_idx" ON "drivers" USING btree ("season_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "grands_prix_season_external_unique" ON "grands_prix" USING btree ("season_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "grands_prix_season_round_unique" ON "grands_prix" USING btree ("season_id","round");--> statement-breakpoint
CREATE INDEX "grands_prix_season_idx" ON "grands_prix" USING btree ("season_id");--> statement-breakpoint
CREATE INDEX "league_members_user_idx" ON "league_members" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "leagues_invite_code_unique" ON "leagues" USING btree ("invite_code");--> statement-breakpoint
CREATE INDEX "leagues_owner_idx" ON "leagues" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "leagues_season_idx" ON "leagues" USING btree ("season_id");--> statement-breakpoint
CREATE UNIQUE INDEX "predictions_user_session_unique" ON "predictions" USING btree ("user_id","session_id");--> statement-breakpoint
CREATE INDEX "predictions_session_idx" ON "predictions" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "predictions_user_idx" ON "predictions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "push_subscriptions_endpoint_unique" ON "push_subscriptions" USING btree ("endpoint");--> statement-breakpoint
CREATE INDEX "push_subscriptions_user_idx" ON "push_subscriptions" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seasons_year_unique" ON "seasons" USING btree ("year");--> statement-breakpoint
CREATE UNIQUE INDEX "seasons_single_active_idx" ON "seasons" USING btree ("is_active") WHERE "seasons"."is_active" = true;--> statement-breakpoint
CREATE INDEX "session_results_session_fetched_idx" ON "session_results" USING btree ("session_id","fetched_at" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "session_scores_user_session_unique" ON "session_scores" USING btree ("user_id","session_id");--> statement-breakpoint
CREATE INDEX "session_scores_session_idx" ON "session_scores" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "session_scores_user_idx" ON "session_scores" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sessions_gp_type_unique" ON "sessions" USING btree ("grand_prix_id","type");--> statement-breakpoint
CREATE INDEX "sessions_status_idx" ON "sessions" USING btree ("status");--> statement-breakpoint
CREATE INDEX "sessions_lock_at_idx" ON "sessions" USING btree ("lock_at_utc");--> statement-breakpoint
CREATE INDEX "sessions_gp_idx" ON "sessions" USING btree ("grand_prix_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");