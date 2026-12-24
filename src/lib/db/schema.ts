import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  customType,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { PADDOCK_DNF_BUCKETS } from "../domain";
import type { ExtraSessionJson } from "../practice-types";

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

/* -------------------------------------------------------------------------- */
/* Enums                                                                       */
/* -------------------------------------------------------------------------- */

export const sessionTypeEnum = pgEnum("session_type", [
  "SPRINT_QUALIFYING",
  "QUALIFYING",
  "SPRINT",
  "RACE",
]);

export const sessionStatusEnum = pgEnum("session_status", [
  "OPEN",
  "LOCKED",
  "LIVE",
  "PROVISIONAL",
  "FINAL",
]);

export const scoreStatusEnum = pgEnum("score_status", ["PROVISIONAL", "FINAL"]);

export const resultSourceEnum = pgEnum("result_source", [
  "JOLPICA",
  "MANUAL",
  "OPENF1",
]);

/* -------------------------------------------------------------------------- */
/* V1.5 enums                                                                  */
/* -------------------------------------------------------------------------- */

export const jokerTypeEnum = pgEnum("joker_type", [
  "DRS_DOUBLE",
  "UNDERCUT_LATE_SWAP",
  "SUPER_SOFT_DNF_SHIELD",
]);

export const predictionChangeSourceEnum = pgEnum("prediction_change_source", [
  "JOKER_SWAP",
  "ADMIN",
]);

export const scoreAdjustmentReasonEnum = pgEnum("score_adjustment_reason", [
  "RESULT_CHANGE",
  "STREAK_CASCADE",
  "ADMIN_REOPEN",
]);

export const badgeTypeEnum = pgEnum("badge_type", [
  "LE_NEZ_CREUX",
  "LE_CHAT_NOIR",
  "L_ETERNEL_SECOND",
]);

export const awardStatusEnum = pgEnum("award_status", ["PROVISIONAL", "FINAL"]);

export const seasonPickKindEnum = pgEnum("season_pick_kind", [
  "DRIVER_CHAMPION",
  "CONSTRUCTOR_CHAMPION",
]);

/* -------------------------------------------------------------------------- */
/* V2 Lot A enums — Paris Paddock                                             */
/* -------------------------------------------------------------------------- */

export const paddockDnfBucketEnum = pgEnum(
  "paddock_dnf_bucket",
  PADDOCK_DNF_BUCKETS,
);

/* -------------------------------------------------------------------------- */
/* Identity                                                                    */
/* -------------------------------------------------------------------------- */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull(),
    avatarSeed: text("avatar_seed").notNull(),
    /** Key of an `AVATAR_COLORS` preset; null = default gradient. */
    avatarColor: text("avatar_color"),
    /** Set when a custom photo exists in `user_avatars` (cache-busting key). */
    avatarUpdatedAt: timestamp("avatar_updated_at", { withTimezone: true }),
    /** `drivers.external_id` / constructor name, shown on the profile. */
    favoriteDriver: text("favorite_driver"),
    favoriteTeam: text("favorite_team"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_unique").on(t.email),
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
  ],
);

/** Custom profile photo: a small client-resized JPEG, one row per user. */
export const userAvatars = pgTable("user_avatars", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  data: bytea("data").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * One row per OTP request. `user_id` is null while the e-mail is unknown
 * (sign-up flow): the account is created only after the code is verified.
 */
export const authChallenges = pgTable(
  "auth_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("auth_challenges_email_created_idx").on(t.email, t.createdAt),
    index("auth_challenges_expires_idx").on(t.expiresAt),
  ],
);

/** Fixed-window rate limiting (OTP, invites, …). */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.key, t.windowStart] }),
    index("rate_limits_window_idx").on(t.windowStart),
    check("rate_limits_count_positive", sql`${t.count} >= 0`),
  ],
);

/* -------------------------------------------------------------------------- */
/* F1 domain                                                                   */
/* -------------------------------------------------------------------------- */

export const seasons = pgTable(
  "seasons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    year: integer("year").notNull(),
    isActive: boolean("is_active").notNull().default(false),
  },
  (t) => [
    uniqueIndex("seasons_year_unique").on(t.year),
    // At most one active season at a time.
    uniqueIndex("seasons_single_active_idx")
      .on(t.isActive)
      .where(sql`${t.isActive} = true`),
  ],
);

export const grandsPrix = pgTable(
  "grands_prix",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    externalId: text("external_id").notNull(),
    round: integer("round").notNull(),
    name: text("name").notNull(),
    circuitName: text("circuit_name").notNull(),
    /**
     * Jolpica `circuitId` (e.g. `monza`). V2 Lot A joins it with
     * `circuit_insights.circuit_key`; nullable for calendars synced before V2.
     */
    circuitExternalId: text("circuit_external_id"),
    country: text("country").notNull(),
    /** IANA identifier, e.g. "Europe/Rome". Jolpica does not provide it. */
    timezone: text("timezone").notNull(),
    startsAtUtc: timestamp("starts_at_utc", { withTimezone: true }).notNull(),
    endsAtUtc: timestamp("ends_at_utc", { withTimezone: true }).notNull(),
    /**
     * Free practices and sprint shootout, displayed as information only. They
     * never open for predictions, so they intentionally stay out of `sessions`.
     */
    extraSessionsJson: jsonb("extra_sessions_json").$type<
      ExtraSessionJson[]
    >(),
  },
  (t) => [
    uniqueIndex("grands_prix_season_external_unique").on(
      t.seasonId,
      t.externalId,
    ),
    uniqueIndex("grands_prix_season_round_unique").on(t.seasonId, t.round),
    index("grands_prix_season_idx").on(t.seasonId),
    index("grands_prix_circuit_idx").on(t.circuitExternalId),
    check("grands_prix_round_positive", sql`${t.round} > 0`),
    check("grands_prix_time_order", sql`${t.endsAtUtc} > ${t.startsAtUtc}`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    grandPrixId: uuid("grand_prix_id")
      .notNull()
      .references(() => grandsPrix.id, { onDelete: "cascade" }),
    type: sessionTypeEnum("type").notNull(),
    startsAtUtc: timestamp("starts_at_utc", { withTimezone: true }).notNull(),
    endsAtUtc: timestamp("ends_at_utc", { withTimezone: true }).notNull(),
    /** Start of the session used as the betting deadline (§2.2). */
    lockAtUtc: timestamp("lock_at_utc", { withTimezone: true }).notNull(),
    /**
     * V1.5 §1.3 — instant when grids, jokers and late swaps become visible to
     * the other league members. Qualifying/Sprint: `lock_at_utc`. Race:
     * `starts_at_utc − 5 min` (late-swap window close).
     */
    revealAtUtc: timestamp("reveal_at_utc", { withTimezone: true }).notNull(),
    status: sessionStatusEnum("status").notNull(),
    oddsPublishedAt: timestamp("odds_published_at", { withTimezone: true }),
    resultsFetchedAt: timestamp("results_fetched_at", { withTimezone: true }),
    /** V2 Lot C — OpenF1 `session_key`, resolved once and cached. */
    openf1SessionKey: integer("openf1_session_key"),
  },
  (t) => [
    uniqueIndex("sessions_gp_type_unique").on(t.grandPrixId, t.type),
    uniqueIndex("sessions_openf1_session_key_unique").on(t.openf1SessionKey),
    index("sessions_status_idx").on(t.status),
    index("sessions_lock_at_idx").on(t.lockAtUtc),
    index("sessions_gp_idx").on(t.grandPrixId),
    check("sessions_time_order", sql`${t.endsAtUtc} > ${t.startsAtUtc}`),
    check("sessions_lock_before_start", sql`${t.lockAtUtc} <= ${t.startsAtUtc}`),
    check(
      "sessions_reveal_after_lock",
      sql`${t.revealAtUtc} >= ${t.lockAtUtc}`,
    ),
    check(
      "sessions_reveal_before_start",
      sql`${t.revealAtUtc} <= ${t.startsAtUtc}`,
    ),
  ],
);

export const drivers = pgTable(
  "drivers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    /** Jolpica `driverId`. */
    externalId: text("external_id").notNull(),
    code: text("code").notNull(),
    number: integer("number"),
    fullName: text("full_name").notNull(),
    /** Jolpica `nationality` (English demonym, e.g. "Dutch"). */
    nationality: text("nationality"),
    teamName: text("team_name").notNull(),
    teamColorHex: text("team_color_hex").notNull(),
    /** OpenF1/F1 media headshot; null when no official photo exists yet. */
    headshotUrl: text("headshot_url"),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [
    uniqueIndex("drivers_season_external_unique").on(t.seasonId, t.externalId),
    index("drivers_season_active_idx").on(t.seasonId, t.isActive),
    check("drivers_code_length", sql`char_length(${t.code}) = 3`),
    check(
      "drivers_number_range",
      sql`${t.number} is null or (${t.number} between 1 and 99)`,
    ),
    check(
      "drivers_team_color_hex",
      sql`${t.teamColorHex} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
  ],
);

/**
 * Official Drivers' Championship snapshot (Jolpica `/driverStandings.json`).
 * One row per driver and per round; the UI reads the latest round.
 */
export const driverStandings = pgTable(
  "driver_standings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    driverId: uuid("driver_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    points: numeric("points", { precision: 7, scale: 2 }).notNull(),
    wins: integer("wins").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("driver_standings_season_round_driver_unique").on(
      t.seasonId,
      t.round,
      t.driverId,
    ),
    index("driver_standings_season_round_idx").on(
      t.seasonId,
      t.round.desc(),
    ),
    check("driver_standings_round_positive", sql`${t.round} > 0`),
    check("driver_standings_position_positive", sql`${t.position} > 0`),
    check("driver_standings_points_positive", sql`${t.points} >= 0`),
    check("driver_standings_wins_positive", sql`${t.wins} >= 0`),
  ],
);

/**
 * Career history of a driver, one row per season. Filled on demand from
 * Jolpica (`/{season}/drivers/{driverId}/driverStandings.json`) and cached so
 * the driver card never has to replay a whole career on every open.
 */
export const driverSeasonStats = pgTable(
  "driver_season_stats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Jolpica `driverId`, stable across seasons (e.g. `max_verstappen`). */
    driverExternalId: text("driver_external_id").notNull(),
    seasonYear: integer("season_year").notNull(),
    constructorId: text("constructor_id"),
    teamName: text("team_name").notNull(),
    teamColorHex: text("team_color_hex").notNull(),
    position: integer("position").notNull(),
    points: numeric("points", { precision: 7, scale: 2 }).notNull(),
    wins: integer("wins").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("driver_season_stats_driver_season_unique").on(
      t.driverExternalId,
      t.seasonYear,
    ),
    index("driver_season_stats_driver_idx").on(t.driverExternalId),
    check(
      "driver_season_stats_year_range",
      sql`${t.seasonYear} between 1950 and 2100`,
    ),
    check(
      "driver_season_stats_position_positive",
      sql`${t.position} > 0`,
    ),
    check(
      "driver_season_stats_points_positive",
      sql`${t.points} >= 0`,
    ),
    check("driver_season_stats_wins_positive", sql`${t.wins} >= 0`),
    check(
      "driver_season_stats_team_color_hex",
      sql`${t.teamColorHex} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
  ],
);

/**
 * Career history of a constructor, one row per season. Filled on demand from
 * Jolpica (`/{season}/constructors/{constructorId}/constructorStandings.json`)
 * and cached so a team card never replays its whole lineage on every open.
 */
export const constructorSeasonStats = pgTable(
  "constructor_season_stats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Jolpica `constructorId` used that season (renames have their own id). */
    constructorExternalId: text("constructor_external_id").notNull(),
    seasonYear: integer("season_year").notNull(),
    teamName: text("team_name").notNull(),
    teamColorHex: text("team_color_hex").notNull(),
    position: integer("position").notNull(),
    points: numeric("points", { precision: 7, scale: 2 }).notNull(),
    wins: integer("wins").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("constructor_season_stats_team_season_unique").on(
      t.constructorExternalId,
      t.seasonYear,
    ),
    index("constructor_season_stats_team_idx").on(t.constructorExternalId),
    check(
      "constructor_season_stats_year_range",
      sql`${t.seasonYear} between 1950 and 2100`,
    ),
    check(
      "constructor_season_stats_position_positive",
      sql`${t.position} > 0`,
    ),
    check(
      "constructor_season_stats_points_positive",
      sql`${t.points} >= 0`,
    ),
    check("constructor_season_stats_wins_positive", sql`${t.wins} >= 0`),
    check(
      "constructor_season_stats_team_color_hex",
      sql`${t.teamColorHex} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
  ],
);

/** Official Constructors' Championship snapshot. */
export const constructorStandings = pgTable(
  "constructor_standings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    teamName: text("team_name").notNull(),
    teamColorHex: text("team_color_hex").notNull(),
    position: integer("position").notNull(),
    points: numeric("points", { precision: 7, scale: 2 }).notNull(),
    wins: integer("wins").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("constructor_standings_season_round_team_unique").on(
      t.seasonId,
      t.round,
      t.teamName,
    ),
    index("constructor_standings_season_round_idx").on(
      t.seasonId,
      t.round.desc(),
    ),
    check("constructor_standings_round_positive", sql`${t.round} > 0`),
    check("constructor_standings_position_positive", sql`${t.position} > 0`),
    check("constructor_standings_points_positive", sql`${t.points} >= 0`),
    check("constructor_standings_wins_positive", sql`${t.wins} >= 0`),
    check(
      "constructor_standings_team_color_hex",
      sql`${t.teamColorHex} ~ '^#[0-9A-Fa-f]{6}$'`,
    ),
  ],
);

export const driverOdds = pgTable(
  "driver_odds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    driverId: uuid("driver_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "cascade" }),
    podiumOdd: numeric("podium_odd", { precision: 5, scale: 2 }).notNull(),
    poleOdd: numeric("pole_odd", { precision: 5, scale: 2 }).notNull(),
    fastestLapOdd: numeric("fastest_lap_odd", {
      precision: 5,
      scale: 2,
    }).notNull(),
    dnfOdd: numeric("dnf_odd", { precision: 5, scale: 2 }).notNull(),
  },
  (t) => [
    uniqueIndex("driver_odds_session_driver_unique").on(
      t.sessionId,
      t.driverId,
    ),
    index("driver_odds_session_idx").on(t.sessionId),
    check(
      "driver_odds_podium_range",
      sql`${t.podiumOdd} between 1.25 and 15.00`,
    ),
    check("driver_odds_pole_range", sql`${t.poleOdd} between 1.25 and 15.00`),
    check(
      "driver_odds_fastest_lap_range",
      sql`${t.fastestLapOdd} between 1.25 and 15.00`,
    ),
    check("driver_odds_dnf_range", sql`${t.dnfOdd} between 1.25 and 15.00`),
  ],
);

/** Normalised result payload + fingerprint used to detect changes (§2.5). */
export const sessionResults = pgTable(
  "session_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    payloadJson: jsonb("payload_json").notNull(),
    resultsHash: text("results_hash").notNull(),
    source: resultSourceEnum("source").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("session_results_session_fetched_idx").on(
      t.sessionId,
      t.fetchedAt.desc(),
    ),
  ],
);

/**
 * V3 — normalised Race Intelligence blocks. The worker writes one row per
 * (session, block); the app only reads. Keeping this separate from
 * `session_results` means an OpenF1 outage can never affect official scoring.
 */
export const SESSION_DATA_BLOCKS = [
  "WEATHER",
  "STINTS",
  "PIT",
  "LAPS",
  "GRID",
  "RACE_CONTROL",
  "INTERVALS",
  "OVERTAKES",
  "LOCATION",
  "CHAMPIONSHIP",
] as const;

export type SessionDataBlock = (typeof SESSION_DATA_BLOCKS)[number];

export const sessionDataBlocks = pgTable(
  "session_data_blocks",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    block: text("block").notNull(),
    payloadJson: jsonb("payload_json").notNull(),
    source: text("source").notNull(),
    status: text("status").notNull().default("OK"),
    fetchedAtUtc: timestamp("fetched_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAtUtc: timestamp("updated_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.block] }),
    index("session_data_blocks_block_idx").on(t.block, t.updatedAtUtc),
    index("session_data_blocks_fetched_idx").on(t.fetchedAtUtc),
    check(
      "session_data_blocks_block_valid",
      sql`${t.block} in ('WEATHER','STINTS','PIT','LAPS','GRID','RACE_CONTROL','INTERVALS','OVERTAKES','LOCATION','CHAMPIONSHIP')`,
    ),
    check(
      "session_data_blocks_source_valid",
      sql`${t.source} in ('JOLPICA','OPENF1','DERIVED')`,
    ),
    check(
      "session_data_blocks_status_valid",
      sql`${t.status} in ('OK','PARTIAL','FAILED')`,
    ),
  ],
);

export const predictions = pgTable(
  "predictions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    p1DriverId: uuid("p1_driver_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "restrict" }),
    p2DriverId: uuid("p2_driver_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "restrict" }),
    p3DriverId: uuid("p3_driver_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "restrict" }),
    /** Top 10 extension: P4–P10 are optional (QUALIFYING keeps the top 3). */
    p4DriverId: uuid("p4_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    p5DriverId: uuid("p5_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    p6DriverId: uuid("p6_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    p7DriverId: uuid("p7_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    p8DriverId: uuid("p8_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    p9DriverId: uuid("p9_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    p10DriverId: uuid("p10_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    poleDriverId: uuid("pole_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    fastestLapDriverId: uuid("fastest_lap_driver_id").references(
      () => drivers.id,
      { onDelete: "restrict" },
    ),
    dnfDriverId: uuid("dnf_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    submittedAtUtc: timestamp("submitted_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAtUtc: timestamp("updated_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("predictions_user_session_unique").on(t.userId, t.sessionId),
    index("predictions_session_idx").on(t.sessionId),
    index("predictions_user_idx").on(t.userId),
    check(
      "predictions_positions_distinct",
      sql`${t.p1DriverId} <> ${t.p2DriverId}
        and ${t.p1DriverId} <> ${t.p3DriverId}
        and ${t.p2DriverId} <> ${t.p3DriverId}
        and (${t.p4DriverId} is null or (
          ${t.p4DriverId} <> ${t.p1DriverId}
          and ${t.p4DriverId} <> ${t.p2DriverId}
          and ${t.p4DriverId} <> ${t.p3DriverId}
        ))
        and (${t.p5DriverId} is null or (
          ${t.p5DriverId} <> ${t.p1DriverId}
          and ${t.p5DriverId} <> ${t.p2DriverId}
          and ${t.p5DriverId} <> ${t.p3DriverId}
          and ${t.p5DriverId} <> ${t.p4DriverId}
        ))
        and (${t.p6DriverId} is null or (
          ${t.p6DriverId} <> ${t.p1DriverId}
          and ${t.p6DriverId} <> ${t.p2DriverId}
          and ${t.p6DriverId} <> ${t.p3DriverId}
          and ${t.p6DriverId} <> ${t.p4DriverId}
          and ${t.p6DriverId} <> ${t.p5DriverId}
        ))
        and (${t.p7DriverId} is null or (
          ${t.p7DriverId} <> ${t.p1DriverId}
          and ${t.p7DriverId} <> ${t.p2DriverId}
          and ${t.p7DriverId} <> ${t.p3DriverId}
          and ${t.p7DriverId} <> ${t.p4DriverId}
          and ${t.p7DriverId} <> ${t.p5DriverId}
          and ${t.p7DriverId} <> ${t.p6DriverId}
        ))
        and (${t.p8DriverId} is null or (
          ${t.p8DriverId} <> ${t.p1DriverId}
          and ${t.p8DriverId} <> ${t.p2DriverId}
          and ${t.p8DriverId} <> ${t.p3DriverId}
          and ${t.p8DriverId} <> ${t.p4DriverId}
          and ${t.p8DriverId} <> ${t.p5DriverId}
          and ${t.p8DriverId} <> ${t.p6DriverId}
          and ${t.p8DriverId} <> ${t.p7DriverId}
        ))
        and (${t.p9DriverId} is null or (
          ${t.p9DriverId} <> ${t.p1DriverId}
          and ${t.p9DriverId} <> ${t.p2DriverId}
          and ${t.p9DriverId} <> ${t.p3DriverId}
          and ${t.p9DriverId} <> ${t.p4DriverId}
          and ${t.p9DriverId} <> ${t.p5DriverId}
          and ${t.p9DriverId} <> ${t.p6DriverId}
          and ${t.p9DriverId} <> ${t.p7DriverId}
          and ${t.p9DriverId} <> ${t.p8DriverId}
        ))
        and (${t.p10DriverId} is null or (
          ${t.p10DriverId} <> ${t.p1DriverId}
          and ${t.p10DriverId} <> ${t.p2DriverId}
          and ${t.p10DriverId} <> ${t.p3DriverId}
          and ${t.p10DriverId} <> ${t.p4DriverId}
          and ${t.p10DriverId} <> ${t.p5DriverId}
          and ${t.p10DriverId} <> ${t.p6DriverId}
          and ${t.p10DriverId} <> ${t.p7DriverId}
          and ${t.p10DriverId} <> ${t.p8DriverId}
          and ${t.p10DriverId} <> ${t.p9DriverId}
        ))`,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* V1.5 — Jokers and audited prediction changes                                */
/* -------------------------------------------------------------------------- */

/**
 * One row per (user, season, joker type): at most 3 rows per player and
 * season. Rows are created on demand with `INSERT ... ON CONFLICT DO NOTHING`.
 */
export const seasonJokers = pgTable(
  "season_jokers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    type: jokerTypeEnum("type").notNull(),
    usedOnSessionId: uuid("used_on_session_id").references(() => sessions.id, {
      onDelete: "cascade",
    }),
    activatedAtUtc: timestamp("activated_at_utc", { withTimezone: true }),
    /** Late-swap detail: `{ slot, old_driver_id, new_driver_id }`. */
    payloadJson: jsonb("payload_json"),
  },
  (t) => [
    uniqueIndex("season_jokers_user_season_type_unique").on(
      t.userId,
      t.seasonId,
      t.type,
    ),
    // Root safety net: one joker per player and session.
    uniqueIndex("season_jokers_one_per_session_idx")
      .on(t.userId, t.usedOnSessionId)
      .where(sql`${t.usedOnSessionId} is not null`),
    index("season_jokers_user_season_idx").on(t.userId, t.seasonId),
    index("season_jokers_session_idx").on(t.usedOnSessionId),
    check(
      "season_jokers_activation_parity",
      sql`(${t.usedOnSessionId} is null) = (${t.activatedAtUtc} is null)`,
    ),
  ],
);

/** Audit trail for writes outside the normal prediction save path (§2.2). */
export const predictionChanges = pgTable(
  "prediction_changes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    predictionId: uuid("prediction_id")
      .notNull()
      .references(() => predictions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    source: predictionChangeSourceEnum("source").notNull(),
    beforeJson: jsonb("before_json").notNull(),
    afterJson: jsonb("after_json").notNull(),
    createdAtUtc: timestamp("created_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("prediction_changes_prediction_idx").on(t.predictionId),
    index("prediction_changes_session_idx").on(t.sessionId),
    index("prediction_changes_user_idx").on(t.userId),
  ],
);

/* -------------------------------------------------------------------------- */
/* V2 Lot A — Paris Paddock & circuit context                                  */
/* -------------------------------------------------------------------------- */

/**
 * V2 §2.1 — one teammate duel per RACE session. Generated when the odds are
 * created (closest pair in the drivers' standings), overridable by the admin
 * before publication, then frozen as soon as the session is OPEN.
 */
export const paddockDuels = pgTable(
  "paddock_duels",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    driverAId: uuid("driver_a_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "restrict" }),
    driverBId: uuid("driver_b_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "restrict" }),
    /** Snapshot of `drivers.team_name` at duel creation (no hard-coded team). */
    teamName: text("team_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("paddock_duels_session_unique").on(t.sessionId),
    check(
      "paddock_duels_distinct_drivers",
      sql`${t.driverAId} <> ${t.driverBId}`,
    ),
    check(
      "paddock_duels_team_name_length",
      sql`char_length(${t.teamName}) between 1 and 80`,
    ),
  ],
);

/**
 * V2 §2.1 — a player's three Paddock answers for the RACE. Deliberately
 * separate from `predictions`: every answer is optional, and the row can be
 * written until the usual lock, then masked until `reveal_at_utc`.
 */
export const paddockPicks = pgTable(
  "paddock_picks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    /** Must be one of `paddock_duels.driver_a_id` / `driver_b_id` (code-level). */
    duelDriverId: uuid("duel_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    safetyCarDeployed: boolean("safety_car_deployed"),
    dnfBucket: paddockDnfBucketEnum("dnf_bucket"),
    submittedAtUtc: timestamp("submitted_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAtUtc: timestamp("updated_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("paddock_picks_user_session_unique").on(t.userId, t.sessionId),
    index("paddock_picks_session_idx").on(t.sessionId),
    index("paddock_picks_user_idx").on(t.userId),
  ],
);

/** V2 §2.1 — last-3 winners, historical Safety-Car rate and known penalties. */
export const circuitInsights = pgTable(
  "circuit_insights",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Jolpica `circuitId`, e.g. `spa`, `monza`. */
    circuitKey: text("circuit_key").notNull(),
    /** `CircuitInsightWinner[]`; null when no reliable history is available. */
    last3WinnersJson: jsonb("last_3_winners_json"),
    /** 0–100, null when it cannot be computed (displayed as « n/d »). */
    safetyCarRatePct: integer("safety_car_rate_pct"),
    /** `CircuitGridPenalty[]`, entered by the admin. */
    knownGridPenaltiesJson: jsonb("known_grid_penalties_json"),
    /** V3 — aggregated weather/tyre/overtake profile of the last editions. */
    briefingJson: jsonb("briefing_json"),
    updatedAtUtc: timestamp("updated_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("circuit_insights_circuit_key_unique").on(t.circuitKey),
    check(
      "circuit_insights_circuit_key_length",
      sql`char_length(${t.circuitKey}) between 1 and 80`,
    ),
    check(
      "circuit_insights_safety_car_rate_range",
      sql`${t.safetyCarRatePct} is null or (${t.safetyCarRatePct} between 0 and 100)`,
    ),
  ],
);

/** One entry of `circuit_insights.last_3_winners_json`. */
export type CircuitInsightWinner = {
  year: number;
  round: number | null;
  raceName: string;
  driverName: string;
  teamName: string | null;
};

/** One entry of `circuit_insights.known_grid_penalties_json`. */
export type CircuitGridPenalty = {
  driverExternalId: string;
  label: string;
};

/* -------------------------------------------------------------------------- */
/* V2.2 — Jeux : défis entre membres                                           */
/* -------------------------------------------------------------------------- */

/**
 * One player-vs-player challenge on a RACE. The challenger picks a driver at
 * creation; the opponent answers by picking another driver before the lock.
 * The winner is derived from the official classification, never stored.
 */
export const gameChallenges = pgTable(
  "game_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    challengerId: uuid("challenger_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    opponentId: uuid("opponent_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    challengerDriverId: uuid("challenger_driver_id")
      .notNull()
      .references(() => drivers.id, { onDelete: "restrict" }),
    /** Null until the opponent answers the challenge. */
    opponentDriverId: uuid("opponent_driver_id").references(() => drivers.id, {
      onDelete: "restrict",
    }),
    /** Optional short taunt shown to the opponent. */
    message: text("message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("game_challenges_session_pair_unique").on(
      t.sessionId,
      t.challengerId,
      t.opponentId,
    ),
    index("game_challenges_challenger_idx").on(t.challengerId, t.sessionId),
    index("game_challenges_opponent_idx").on(t.opponentId, t.sessionId),
    check(
      "game_challenges_distinct_players",
      sql`${t.challengerId} <> ${t.opponentId}`,
    ),
    check(
      "game_challenges_distinct_drivers",
      sql`${t.opponentDriverId} is null or ${t.opponentDriverId} <> ${t.challengerDriverId}`,
    ),
    check(
      "game_challenges_message_length",
      sql`${t.message} is null or char_length(${t.message}) between 1 and 80`,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* Leagues                                                                     */
/* -------------------------------------------------------------------------- */

export const leagues = pgTable(
  "leagues",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    inviteCode: text("invite_code").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("leagues_invite_code_unique").on(t.inviteCode),
    index("leagues_owner_idx").on(t.ownerId),
    index("leagues_season_idx").on(t.seasonId),
    check("leagues_name_length", sql`char_length(${t.name}) between 1 and 60`),
    check(
      "leagues_invite_code_format",
      sql`${t.inviteCode} ~ '^[A-Z0-9]{8}$'`,
    ),
  ],
);

export const leagueMembers = pgTable(
  "league_members",
  {
    leagueId: uuid("league_id")
      .notNull()
      .references(() => leagues.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAtUtc: timestamp("joined_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.leagueId, t.userId] }),
    index("league_members_user_idx").on(t.userId),
  ],
);

/* -------------------------------------------------------------------------- */
/* V2.1 — Season picks (champion pilote / écurie)                              */
/* -------------------------------------------------------------------------- */

/**
 * One row per player, season and kind. `choice` is a `drivers.external_id`
 * (DRIVER_CHAMPION) or a constructor name (CONSTRUCTOR_CHAMPION). Points are
 * derived from the final standings, never stored.
 */
export const seasonPicks = pgTable(
  "season_picks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    seasonId: uuid("season_id")
      .notNull()
      .references(() => seasons.id, { onDelete: "cascade" }),
    kind: seasonPickKindEnum("kind").notNull(),
    choice: text("choice").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("season_picks_user_season_kind_unique").on(
      t.userId,
      t.seasonId,
      t.kind,
    ),
    index("season_picks_season_idx").on(t.seasonId),
    check("season_picks_choice_length", sql`char_length(${t.choice}) between 1 and 64`),
  ],
);

/* -------------------------------------------------------------------------- */
/* V2 Lot B — League teams                                                    */
/* -------------------------------------------------------------------------- */

/**
 * V2 §3.1 — a team of 1 to 3 league members. The duo is the norm; a third
 * member absorbs an odd number of players.
 */
export const leagueTeams = pgTable(
  "league_teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leagueId: uuid("league_id")
      .notNull()
      .references(() => leagues.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("league_teams_league_name_unique").on(t.leagueId, t.name),
    // Required by the composite FK of `league_team_members`.
    uniqueIndex("league_teams_id_league_unique").on(t.id, t.leagueId),
    index("league_teams_league_idx").on(t.leagueId),
    check("league_teams_name_length", sql`char_length(${t.name}) between 1 and 48`),
  ],
);

/**
 * V2 §3.1 — one row per team member. The composite foreign keys enforce two
 * invariants even if a service forgets them:
 * - the team belongs to the same league as the membership row;
 * - the user is actually a member of that league (and leaves with them).
 */
export const leagueTeamMembers = pgTable(
  "league_team_members",
  {
    teamId: uuid("team_id").notNull(),
    leagueId: uuid("league_id").notNull(),
    userId: uuid("user_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    uniqueIndex("league_team_members_league_user_unique").on(
      t.leagueId,
      t.userId,
    ),
    index("league_team_members_team_idx").on(t.teamId),
    index("league_team_members_user_idx").on(t.userId),
    foreignKey({
      columns: [t.teamId, t.leagueId],
      foreignColumns: [leagueTeams.id, leagueTeams.leagueId],
      name: "league_team_members_team_fk",
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.leagueId, t.userId],
      foreignColumns: [leagueMembers.leagueId, leagueMembers.userId],
      name: "league_team_members_member_fk",
    }).onDelete("cascade"),
  ],
);

/** V1.5 §3.4 — weekend badges, PROVISIONAL then frozen at FINAL. */
export const leagueAwards = pgTable(
  "league_awards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    leagueId: uuid("league_id")
      .notNull()
      .references(() => leagues.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    badgeType: badgeTypeEnum("badge_type").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    valueJson: jsonb("value_json").notNull(),
    status: awardStatusEnum("status").notNull(),
    awardedAtUtc: timestamp("awarded_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("league_awards_unique").on(
      t.leagueId,
      t.sessionId,
      t.badgeType,
      t.userId,
    ),
    index("league_awards_session_idx").on(t.sessionId),
    index("league_awards_user_idx").on(t.userId),
  ],
);

/* -------------------------------------------------------------------------- */
/* V2 Lot C — Live estimation                                                  */
/* -------------------------------------------------------------------------- */

export const liveHealthEnum = pgEnum("live_health", [
  "OK",
  "DEGRADED",
  "BLOCKED",
]);

/**
 * Last valid live snapshot per session. The live service writes it, the app
 * reads it; `session_scores` is never touched by the live pipeline.
 */
export const liveState = pgTable(
  "live_state",
  {
    sessionId: uuid("session_id")
      .primaryKey()
      .references(() => sessions.id, { onDelete: "cascade" }),
    payloadJson: jsonb("payload_json").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    health: liveHealthEnum("health").notNull().default("OK"),
  },
  (t) => [index("live_state_updated_idx").on(t.updatedAt)],
);

/** Live estimate points, deliberately separate from `session_scores`. */
export const liveSessionScores = pgTable(
  "live_session_scores",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    livePoints: integer("live_points").notNull(),
    updatedAtUtc: timestamp("updated_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.sessionId] }),
    index("live_session_scores_session_idx").on(t.sessionId),
    index("live_session_scores_user_idx").on(t.userId),
    check("live_session_scores_points_positive", sql`${t.livePoints} >= 0`),
  ],
);

/** Live league ranking with the previous rank for the arrow deltas. */
export const liveLeagueRanks = pgTable(
  "live_league_ranks",
  {
    leagueId: uuid("league_id")
      .notNull()
      .references(() => leagues.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rank: integer("rank").notNull(),
    prevRank: integer("prev_rank"),
    updatedAtUtc: timestamp("updated_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.leagueId, t.sessionId, t.userId] }),
    index("live_league_ranks_league_session_idx").on(t.leagueId, t.sessionId),
    index("live_league_ranks_user_idx").on(t.userId),
    check("live_league_ranks_rank_positive", sql`${t.rank} > 0`),
    check(
      "live_league_ranks_prev_rank_positive",
      sql`${t.prevRank} is null or ${t.prevRank} > 0`,
    ),
  ],
);

/* -------------------------------------------------------------------------- */
/* Scoring & notifications                                                     */
/* -------------------------------------------------------------------------- */

export const sessionScores = pgTable(
  "session_scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    pointsAwarded: integer("points_awarded").notNull(),
    breakdownJson: jsonb("breakdown_json").notNull(),
    status: scoreStatusEnum("status").notNull(),
    calculatedAtUtc: timestamp("calculated_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("session_scores_user_session_unique").on(t.userId, t.sessionId),
    index("session_scores_session_idx").on(t.sessionId),
    index("session_scores_user_idx").on(t.userId),
    check("session_scores_points_positive", sql`${t.pointsAwarded} >= 0`),
  ],
);

/** V1.5 §3.2 — append-only trail of every score recalculation. */
export const scoreAdjustments = pgTable(
  "score_adjustments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    oldPoints: integer("old_points").notNull(),
    newPoints: integer("new_points").notNull(),
    delta: integer("delta").notNull(),
    reason: scoreAdjustmentReasonEnum("reason").notNull(),
    resultsHash: text("results_hash").notNull(),
    createdAtUtc: timestamp("created_at_utc", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("score_adjustments_user_session_idx").on(t.userId, t.sessionId),
    index("score_adjustments_session_idx").on(t.sessionId),
    check("score_adjustments_delta_consistent", sql`${t.delta} = ${t.newPoints} - ${t.oldPoints}`),
  ],
);

/**
 * V1.5 §2.4 — deduplicates push notifications: `SCORE_CHANGE` per results
 * hash, `MORNING_PICKS` per season and day, `SESSION_START` per session start,
 * `SCORE_READY` per session.
 */
export const notificationLog = pgTable(
  "notification_log",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    ref: text("ref").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.kind, t.ref] }),
    index("notification_log_sent_idx").on(t.sentAt),
  ],
);

export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("push_subscriptions_endpoint_unique").on(t.endpoint),
    index("push_subscriptions_user_idx").on(t.userId),
  ],
);

/** No longer written: reminders are deduplicated by `notification_log`. */
export const reminderLog = pgTable(
  "reminder_log",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    sentAt: timestamp("sent_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.sessionId] })],
);

/* -------------------------------------------------------------------------- */
/* Inferred types (used by the API and the UI from Phase 2 onwards)            */
/* -------------------------------------------------------------------------- */

export type User = typeof users.$inferSelect;
export type Season = typeof seasons.$inferSelect;
export type GrandPrix = typeof grandsPrix.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type Driver = typeof drivers.$inferSelect;
export type DriverStanding = typeof driverStandings.$inferSelect;
export type DriverSeasonStat = typeof driverSeasonStats.$inferSelect;
export type ConstructorSeasonStat =
  typeof constructorSeasonStats.$inferSelect;
export type ConstructorStanding = typeof constructorStandings.$inferSelect;
export type DriverOdd = typeof driverOdds.$inferSelect;
export type Prediction = typeof predictions.$inferSelect;
export type League = typeof leagues.$inferSelect;
export type SessionScore = typeof sessionScores.$inferSelect;
export type SeasonJoker = typeof seasonJokers.$inferSelect;
export type PredictionChange = typeof predictionChanges.$inferSelect;
export type ScoreAdjustment = typeof scoreAdjustments.$inferSelect;
export type LeagueAward = typeof leagueAwards.$inferSelect;
export type LeagueTeam = typeof leagueTeams.$inferSelect;
export type LeagueTeamMember = typeof leagueTeamMembers.$inferSelect;
export type LiveState = typeof liveState.$inferSelect;
export type LiveSessionScore = typeof liveSessionScores.$inferSelect;
export type LiveLeagueRank = typeof liveLeagueRanks.$inferSelect;
export type NotificationLogEntry = typeof notificationLog.$inferSelect;
export type SeasonPick = typeof seasonPicks.$inferSelect;
export type GameChallenge = typeof gameChallenges.$inferSelect;
export type PaddockDuel = typeof paddockDuels.$inferSelect;
export type PaddockPick = typeof paddockPicks.$inferSelect;
export type CircuitInsight = typeof circuitInsights.$inferSelect;
