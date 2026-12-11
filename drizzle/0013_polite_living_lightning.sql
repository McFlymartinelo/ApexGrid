CREATE TABLE "session_data_blocks" (
	"session_id" uuid NOT NULL,
	"block" text NOT NULL,
	"payload_json" jsonb NOT NULL,
	"source" text NOT NULL,
	"status" text DEFAULT 'OK' NOT NULL,
	"fetched_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at_utc" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_data_blocks_session_id_block_pk" PRIMARY KEY("session_id","block"),
	CONSTRAINT "session_data_blocks_block_valid" CHECK ("session_data_blocks"."block" in ('WEATHER','STINTS','PIT','LAPS','GRID','RACE_CONTROL','INTERVALS','OVERTAKES','LOCATION','CHAMPIONSHIP')),
	CONSTRAINT "session_data_blocks_source_valid" CHECK ("session_data_blocks"."source" in ('JOLPICA','OPENF1','DERIVED')),
	CONSTRAINT "session_data_blocks_status_valid" CHECK ("session_data_blocks"."status" in ('OK','PARTIAL','FAILED'))
);
--> statement-breakpoint
ALTER TABLE "circuit_insights" ADD COLUMN "briefing_json" jsonb;--> statement-breakpoint
ALTER TABLE "session_data_blocks" ADD CONSTRAINT "session_data_blocks_session_id_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."sessions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "session_data_blocks_block_idx" ON "session_data_blocks" USING btree ("block","updated_at_utc");--> statement-breakpoint
CREATE INDEX "session_data_blocks_fetched_idx" ON "session_data_blocks" USING btree ("fetched_at_utc");