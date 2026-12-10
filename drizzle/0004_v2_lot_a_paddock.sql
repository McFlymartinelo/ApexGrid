CREATE TYPE "public"."paddock_dnf_bucket" AS ENUM('0_1', '2_3', '4_PLUS');--> statement-breakpoint
CREATE TABLE "circuit_insights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"circuit_key" text NOT NULL,
	"last_3_winners_json" jsonb,
	"safety_car_rate_pct" integer,
	"known_grid_penalties_json" jsonb,
	"updated_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "circuit_insights_circuit_key_length" CHECK (char_length("circuit_insights"."circuit_key") between 1 and 80),
	CONSTRAINT "circuit_insights_safety_car_rate_range" CHECK ("circuit_insights"."safety_car_rate_pct" is null or ("circuit_insights"."safety_car_rate_pct" between 0 and 100))
);
--> statement-breakpoint
CREATE TABLE "paddock_duels" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"driver_a_id" uuid NOT NULL,
	"driver_b_id" uuid NOT NULL,
	"team_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "paddock_duels_distinct_drivers" CHECK ("paddock_duels"."driver_a_id" <> "paddock_duels"."driver_b_id"),
	CONSTRAINT "paddock_duels_team_name_length" CHECK (char_length("paddock_duels"."team_name") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "paddock_picks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"session_id" uuid NOT NULL,
	"duel_driver_id" uuid,
	"safety_car_deployed" boolean,
	"dnf_bucket" "paddock_dnf_bucket",
	"submitted_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at_utc" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "grands_prix" ADD COLUMN "circuit_external_id" text;--> statement-breakpoint
ALTER TABLE "paddock_duels" ADD CONSTRAINT "paddock_duels_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paddock_duels" ADD CONSTRAINT "paddock_duels_driver_a_id_drivers_id_fk" FOREIGN KEY ("driver_a_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paddock_duels" ADD CONSTRAINT "paddock_duels_driver_b_id_drivers_id_fk" FOREIGN KEY ("driver_b_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paddock_picks" ADD CONSTRAINT "paddock_picks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paddock_picks" ADD CONSTRAINT "paddock_picks_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paddock_picks" ADD CONSTRAINT "paddock_picks_duel_driver_id_drivers_id_fk" FOREIGN KEY ("duel_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "circuit_insights_circuit_key_unique" ON "circuit_insights" USING btree ("circuit_key");--> statement-breakpoint
CREATE UNIQUE INDEX "paddock_duels_session_unique" ON "paddock_duels" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "paddock_picks_user_session_unique" ON "paddock_picks" USING btree ("user_id","session_id");--> statement-breakpoint
CREATE INDEX "paddock_picks_session_idx" ON "paddock_picks" USING btree ("session_id");--> statement-breakpoint
CREATE INDEX "paddock_picks_user_idx" ON "paddock_picks" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "grands_prix_circuit_idx" ON "grands_prix" USING btree ("circuit_external_id");