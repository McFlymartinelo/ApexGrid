CREATE TABLE "constructor_standings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"team_name" text NOT NULL,
	"team_color_hex" text NOT NULL,
	"position" integer NOT NULL,
	"points" numeric(7, 2) NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "constructor_standings_round_positive" CHECK ("constructor_standings"."round" > 0),
	CONSTRAINT "constructor_standings_position_positive" CHECK ("constructor_standings"."position" > 0),
	CONSTRAINT "constructor_standings_points_positive" CHECK ("constructor_standings"."points" >= 0),
	CONSTRAINT "constructor_standings_wins_positive" CHECK ("constructor_standings"."wins" >= 0),
	CONSTRAINT "constructor_standings_team_color_hex" CHECK ("constructor_standings"."team_color_hex" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "driver_standings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"season_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"driver_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"points" numeric(7, 2) NOT NULL,
	"wins" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "driver_standings_round_positive" CHECK ("driver_standings"."round" > 0),
	CONSTRAINT "driver_standings_position_positive" CHECK ("driver_standings"."position" > 0),
	CONSTRAINT "driver_standings_points_positive" CHECK ("driver_standings"."points" >= 0),
	CONSTRAINT "driver_standings_wins_positive" CHECK ("driver_standings"."wins" >= 0)
);
--> statement-breakpoint
ALTER TABLE "predictions" DROP CONSTRAINT "predictions_podium_distinct";--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "p4_driver_id" uuid;--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "p5_driver_id" uuid;--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "p6_driver_id" uuid;--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "p7_driver_id" uuid;--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "p8_driver_id" uuid;--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "p9_driver_id" uuid;--> statement-breakpoint
ALTER TABLE "predictions" ADD COLUMN "p10_driver_id" uuid;--> statement-breakpoint
ALTER TABLE "constructor_standings" ADD CONSTRAINT "constructor_standings_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_standings" ADD CONSTRAINT "driver_standings_season_id_seasons_id_fk" FOREIGN KEY ("season_id") REFERENCES "public"."seasons"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "driver_standings" ADD CONSTRAINT "driver_standings_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "constructor_standings_season_round_team_unique" ON "constructor_standings" USING btree ("season_id","round","team_name");--> statement-breakpoint
CREATE INDEX "constructor_standings_season_round_idx" ON "constructor_standings" USING btree ("season_id","round" DESC NULLS LAST);--> statement-breakpoint
CREATE UNIQUE INDEX "driver_standings_season_round_driver_unique" ON "driver_standings" USING btree ("season_id","round","driver_id");--> statement-breakpoint
CREATE INDEX "driver_standings_season_round_idx" ON "driver_standings" USING btree ("season_id","round" DESC NULLS LAST);--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p4_driver_id_drivers_id_fk" FOREIGN KEY ("p4_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p5_driver_id_drivers_id_fk" FOREIGN KEY ("p5_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p6_driver_id_drivers_id_fk" FOREIGN KEY ("p6_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p7_driver_id_drivers_id_fk" FOREIGN KEY ("p7_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p8_driver_id_drivers_id_fk" FOREIGN KEY ("p8_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p9_driver_id_drivers_id_fk" FOREIGN KEY ("p9_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_p10_driver_id_drivers_id_fk" FOREIGN KEY ("p10_driver_id") REFERENCES "public"."drivers"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "predictions" ADD CONSTRAINT "predictions_positions_distinct" CHECK ("predictions"."p1_driver_id" <> "predictions"."p2_driver_id"
        and "predictions"."p1_driver_id" <> "predictions"."p3_driver_id"
        and "predictions"."p2_driver_id" <> "predictions"."p3_driver_id"
        and ("predictions"."p4_driver_id" is null or (
          "predictions"."p4_driver_id" <> "predictions"."p1_driver_id"
          and "predictions"."p4_driver_id" <> "predictions"."p2_driver_id"
          and "predictions"."p4_driver_id" <> "predictions"."p3_driver_id"
        ))
        and ("predictions"."p5_driver_id" is null or (
          "predictions"."p5_driver_id" <> "predictions"."p1_driver_id"
          and "predictions"."p5_driver_id" <> "predictions"."p2_driver_id"
          and "predictions"."p5_driver_id" <> "predictions"."p3_driver_id"
          and "predictions"."p5_driver_id" <> "predictions"."p4_driver_id"
        ))
        and ("predictions"."p6_driver_id" is null or (
          "predictions"."p6_driver_id" <> "predictions"."p1_driver_id"
          and "predictions"."p6_driver_id" <> "predictions"."p2_driver_id"
          and "predictions"."p6_driver_id" <> "predictions"."p3_driver_id"
          and "predictions"."p6_driver_id" <> "predictions"."p4_driver_id"
          and "predictions"."p6_driver_id" <> "predictions"."p5_driver_id"
        ))
        and ("predictions"."p7_driver_id" is null or (
          "predictions"."p7_driver_id" <> "predictions"."p1_driver_id"
          and "predictions"."p7_driver_id" <> "predictions"."p2_driver_id"
          and "predictions"."p7_driver_id" <> "predictions"."p3_driver_id"
          and "predictions"."p7_driver_id" <> "predictions"."p4_driver_id"
          and "predictions"."p7_driver_id" <> "predictions"."p5_driver_id"
          and "predictions"."p7_driver_id" <> "predictions"."p6_driver_id"
        ))
        and ("predictions"."p8_driver_id" is null or (
          "predictions"."p8_driver_id" <> "predictions"."p1_driver_id"
          and "predictions"."p8_driver_id" <> "predictions"."p2_driver_id"
          and "predictions"."p8_driver_id" <> "predictions"."p3_driver_id"
          and "predictions"."p8_driver_id" <> "predictions"."p4_driver_id"
          and "predictions"."p8_driver_id" <> "predictions"."p5_driver_id"
          and "predictions"."p8_driver_id" <> "predictions"."p6_driver_id"
          and "predictions"."p8_driver_id" <> "predictions"."p7_driver_id"
        ))
        and ("predictions"."p9_driver_id" is null or (
          "predictions"."p9_driver_id" <> "predictions"."p1_driver_id"
          and "predictions"."p9_driver_id" <> "predictions"."p2_driver_id"
          and "predictions"."p9_driver_id" <> "predictions"."p3_driver_id"
          and "predictions"."p9_driver_id" <> "predictions"."p4_driver_id"
          and "predictions"."p9_driver_id" <> "predictions"."p5_driver_id"
          and "predictions"."p9_driver_id" <> "predictions"."p6_driver_id"
          and "predictions"."p9_driver_id" <> "predictions"."p7_driver_id"
          and "predictions"."p9_driver_id" <> "predictions"."p8_driver_id"
        ))
        and ("predictions"."p10_driver_id" is null or (
          "predictions"."p10_driver_id" <> "predictions"."p1_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p2_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p3_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p4_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p5_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p6_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p7_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p8_driver_id"
          and "predictions"."p10_driver_id" <> "predictions"."p9_driver_id"
        )));