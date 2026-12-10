CREATE TABLE "game_challenges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"session_id" uuid NOT NULL,
	"challenger_id" uuid NOT NULL,
	"opponent_id" uuid NOT NULL,
	"challenger_driver_id" uuid NOT NULL,
	"opponent_driver_id" uuid,
	"message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "game_challenges_distinct_players" CHECK ("game_challenges"."challenger_id" <> "game_challenges"."opponent_id"),
	CONSTRAINT "game_challenges_distinct_drivers" CHECK ("game_challenges"."opponent_driver_id" is null or "game_challenges"."opponent_driver_id" <> "game_challenges"."challenger_driver_id"),
	CONSTRAINT "game_challenges_message_length" CHECK ("game_challenges"."message" is null or char_length("game_challenges"."message") between 1 and 80)
);
--> statement-breakpoint
ALTER TABLE "game_challenges" ADD CONSTRAINT "game_challenges_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_challenges" ADD CONSTRAINT "game_challenges_challenger_id_users_id_fk" FOREIGN KEY ("challenger_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_challenges" ADD CONSTRAINT "game_challenges_opponent_id_users_id_fk" FOREIGN KEY ("opponent_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_challenges" ADD CONSTRAINT "game_challenges_challenger_driver_id_drivers_id_fk" FOREIGN KEY ("challenger_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "game_challenges" ADD CONSTRAINT "game_challenges_opponent_driver_id_drivers_id_fk" FOREIGN KEY ("opponent_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "game_challenges_session_pair_unique" ON "game_challenges" USING btree ("session_id","challenger_id","opponent_id");--> statement-breakpoint
CREATE INDEX "game_challenges_challenger_idx" ON "game_challenges" USING btree ("challenger_id","session_id");--> statement-breakpoint
CREATE INDEX "game_challenges_opponent_idx" ON "game_challenges" USING btree ("opponent_id","session_id");