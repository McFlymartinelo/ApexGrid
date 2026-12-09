import { sql } from "drizzle-orm";
import {
  boolean,
  check,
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

/* -------------------------------------------------------------------------- */
/* Enums                                                                       */
/* -------------------------------------------------------------------------- */

export const sessionTypeEnum = pgEnum("session_type", [
  "QUALIFYING",
  "SPRINT",
  "RACE",
]);

export const sessionStatusEnum = pgEnum("session_status", [
  "OPEN",
  "LOCKED",
  "PROVISIONAL",
  "FINAL",
]);

export const scoreStatusEnum = pgEnum("score_status", ["PROVISIONAL", "FINAL"]);

export const resultSourceEnum = pgEnum("result_source", ["JOLPICA", "MANUAL"]);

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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_unique").on(t.email),
    check("users_email_lowercase", sql`${t.email} = lower(${t.email})`),
  ],
);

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
    country: text("country").notNull(),
    /** IANA identifier, e.g. "Europe/Rome". Jolpica does not provide it. */
    timezone: text("timezone").notNull(),
    startsAtUtc: timestamp("starts_at_utc", { withTimezone: true }).notNull(),
    endsAtUtc: timestamp("ends_at_utc", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("grands_prix_season_external_unique").on(
      t.seasonId,
      t.externalId,
    ),
    uniqueIndex("grands_prix_season_round_unique").on(t.seasonId, t.round),
    index("grands_prix_season_idx").on(t.seasonId),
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
    status: sessionStatusEnum("status").notNull(),
    oddsPublishedAt: timestamp("odds_published_at", { withTimezone: true }),
    resultsFetchedAt: timestamp("results_fetched_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("sessions_gp_type_unique").on(t.grandPrixId, t.type),
    index("sessions_status_idx").on(t.status),
    index("sessions_lock_at_idx").on(t.lockAtUtc),
    index("sessions_gp_idx").on(t.grandPrixId),
    check("sessions_time_order", sql`${t.endsAtUtc} > ${t.startsAtUtc}`),
    check("sessions_lock_before_start", sql`${t.lockAtUtc} <= ${t.startsAtUtc}`),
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
    teamName: text("team_name").notNull(),
    teamColorHex: text("team_color_hex").notNull(),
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
      "predictions_podium_distinct",
      sql`${t.p1DriverId} <> ${t.p2DriverId} and ${t.p2DriverId} <> ${t.p3DriverId} and ${t.p1DriverId} <> ${t.p3DriverId}`,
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

/** Guarantees one reminder per user and session. */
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
export type DriverOdd = typeof driverOdds.$inferSelect;
export type Prediction = typeof predictions.$inferSelect;
export type League = typeof leagues.$inferSelect;
export type SessionScore = typeof sessionScores.$inferSelect;
