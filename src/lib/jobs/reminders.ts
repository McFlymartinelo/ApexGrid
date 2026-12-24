import { and, eq, gt, gte, inArray, lte } from "drizzle-orm";

import { getDb } from "../db";
import {
  grandsPrix,
  leagueMembers,
  leagues,
  notificationLog,
  predictions,
  pushSubscriptions,
  sessions,
  sessionScores,
} from "../db/schema";
import {
  buildMorningPush,
  buildScoreReadyPush,
  buildStartPush,
  dueStartEvents,
  missingPicks,
  morningWindow,
  notificationsTimeZone,
  type PlayerGrids,
  type SessionRef,
} from "../notifications/session-push";
import { poleLockAt } from "../pole-lock";
import { deliverToUser } from "../push/deliver";
import {
  configureWebPush,
  getVapidConfig,
  type PushPayload,
  type PushSendOptions,
  type sendWebPush,
} from "../push/service";

/** Covers a whole weekend, so that qualifying is loaded with its race. */
const LOOKAHEAD_MS = 4 * 24 * 60 * 60 * 1000;
/** Older scores are a backfill, not news. */
const SCORE_MAX_AGE_MS = 48 * 60 * 60 * 1000;
const SCORE_TTL_SECONDS = 24 * 60 * 60;

type NotificationKind = "MORNING_PICKS" | "SESSION_START" | "SCORE_READY";

export type ReminderJobResult = {
  skippedNoVapid: boolean;
  morning: number;
  starts: number;
  scores: number;
};

export type ReminderDeps = {
  send?: typeof sendWebPush;
};

const sessionColumns = {
  id: sessions.id,
  type: sessions.type,
  status: sessions.status,
  startsAtUtc: sessions.startsAtUtc,
  lockAtUtc: sessions.lockAtUtc,
  oddsPublishedAt: sessions.oddsPublishedAt,
  grandPrixId: grandsPrix.id,
  grandPrixName: grandsPrix.name,
  grandPrixCountry: grandsPrix.country,
  seasonId: grandsPrix.seasonId,
  extraSessionsJson: grandsPrix.extraSessionsJson,
};

type UpcomingSession = SessionRef & { seasonId: string; open: boolean };

/** Sessions not started yet, with the instant their pole pick freezes. */
async function upcomingSessions(now: Date): Promise<UpcomingSession[]> {
  const rows = await getDb()
    .select(sessionColumns)
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(
      and(
        inArray(sessions.status, ["OPEN", "LOCKED"]),
        gt(sessions.startsAtUtc, now),
        lte(sessions.startsAtUtc, new Date(now.getTime() + LOOKAHEAD_MS)),
      ),
    );

  return rows.map((row) => {
    // A qualifying already started is not loaded, which also gives null: the
    // race pole is frozen by then.
    const poleLock = poleLockAt({
      type: row.type,
      sessions: rows.filter((other) => other.grandPrixId === row.grandPrixId),
      extraSessionsJson: row.extraSessionsJson,
    });
    return {
      id: row.id,
      type: row.type,
      grandPrixId: row.grandPrixId,
      grandPrixName: row.grandPrixName,
      grandPrixCountry: row.grandPrixCountry,
      seasonId: row.seasonId,
      startsAtUtc: row.startsAtUtc,
      lockAtUtc: row.lockAtUtc,
      // Already frozen: nothing left to ask.
      poleLockAtUtc: poleLock && poleLock > now ? poleLock : null,
      open:
        row.status === "OPEN" &&
        row.oddsPublishedAt !== null &&
        row.lockAtUtc > now,
    };
  });
}

/** League members of the season with at least one subscribed device. */
async function subscribedMembers(seasonId: string): Promise<string[]> {
  const rows = await getDb()
    .selectDistinct({ userId: leagueMembers.userId })
    .from(leagueMembers)
    .innerJoin(leagues, eq(leagues.id, leagueMembers.leagueId))
    .innerJoin(
      pushSubscriptions,
      eq(pushSubscriptions.userId, leagueMembers.userId),
    )
    .where(eq(leagues.seasonId, seasonId));
  return rows.map((row) => row.userId);
}

/** Grids already saved, per player and session. */
async function savedGrids(
  sessionIds: readonly string[],
): Promise<Map<string, Map<string, { hasPole: boolean }>>> {
  const byUser = new Map<string, Map<string, { hasPole: boolean }>>();
  if (sessionIds.length === 0) return byUser;
  const rows = await getDb()
    .select({
      userId: predictions.userId,
      sessionId: predictions.sessionId,
      poleDriverId: predictions.poleDriverId,
    })
    .from(predictions)
    .where(inArray(predictions.sessionId, [...sessionIds]));
  for (const row of rows) {
    const grids = byUser.get(row.userId) ?? new Map();
    grids.set(row.sessionId, { hasPole: row.poleDriverId !== null });
    byUser.set(row.userId, grids);
  }
  return byUser;
}

const NO_GRIDS: PlayerGrids = new Map();

/**
 * The three weekend pushes, each sent once per player (`notification_log`):
 * - in the morning, to players missing a grid or a pole that closes before
 *   the next one;
 * - 1 h before qualifying, sprint qualifying, sprint and race;
 * - once the score of a session is calculated.
 *
 * The log row is written after a successful send, so a failed push is retried
 * on the next run.
 */
export async function runReminderJob(
  now: Date = new Date(),
  deps: ReminderDeps = {},
): Promise<ReminderJobResult> {
  const summary: ReminderJobResult = {
    skippedNoVapid: false,
    morning: 0,
    starts: 0,
    scores: 0,
  };
  const vapid = getVapidConfig();
  if (!vapid) return { ...summary, skippedNoVapid: true };
  configureWebPush(vapid);

  const db = getDb();
  const timeZone = notificationsTimeZone();

  const alreadySent = async (kind: NotificationKind, ref: string) => {
    const rows = await db
      .select({ userId: notificationLog.userId })
      .from(notificationLog)
      .where(and(eq(notificationLog.kind, kind), eq(notificationLog.ref, ref)));
    return new Set(rows.map((row) => row.userId));
  };

  const deliver = async (
    userId: string,
    kind: NotificationKind,
    ref: string,
    payload: PushPayload,
    options: PushSendOptions,
  ): Promise<number> => {
    if (!(await deliverToUser(userId, payload, options, deps.send))) return 0;
    await db
      .insert(notificationLog)
      .values({ userId, kind, ref })
      .onConflictDoNothing();
    return 1;
  };

  const secondsUntil = (date: Date) =>
    Math.max(60, Math.floor((date.getTime() - now.getTime()) / 1000));

  const upcoming = await upcomingSessions(now);
  const open = upcoming.filter((session) => session.open);
  const grids = await savedGrids(open.map((session) => session.id));

  // --- Morning -------------------------------------------------------------
  const morning = morningWindow(now, timeZone);
  if (morning) {
    for (const seasonId of new Set(open.map((session) => session.seasonId))) {
      const seasonSessions = open.filter(
        (session) => session.seasonId === seasonId,
      );
      const ref = `${seasonId}:${morning.day}`;
      const sent = await alreadySent("MORNING_PICKS", ref);
      for (const userId of await subscribedMembers(seasonId)) {
        if (sent.has(userId)) continue;
        const todos = missingPicks(
          seasonSessions,
          grids.get(userId) ?? NO_GRIDS,
        ).filter(
          (todo) => todo.deadline > morning.from && todo.deadline <= morning.to,
        );
        if (todos.length === 0) continue;
        summary.morning += await deliver(
          userId,
          "MORNING_PICKS",
          ref,
          buildMorningPush(todos, morning.day, timeZone),
          { ttlSeconds: secondsUntil(todos[0]!.deadline) },
        );
      }
    }
  }

  // --- 1 h before the start ------------------------------------------------
  for (const event of dueStartEvents(upcoming, now)) {
    const weekend = upcoming.filter(
      (session) => session.grandPrixId === event.session.grandPrixId,
    );
    const sent = await alreadySent("SESSION_START", event.ref);
    for (const userId of await subscribedMembers(weekend[0]!.seasonId)) {
      if (sent.has(userId)) continue;
      summary.starts += await deliver(
        userId,
        "SESSION_START",
        event.ref,
        buildStartPush({
          event,
          openSessions: weekend.filter((session) => session.open),
          grids: grids.get(userId) ?? NO_GRIDS,
          now,
          timeZone,
        }),
        { ttlSeconds: secondsUntil(event.startsAtUtc), urgency: "high" },
      );
    }
  }

  // --- Score available -----------------------------------------------------
  const scored = await db
    .selectDistinct({
      id: sessions.id,
      type: sessions.type,
      startsAtUtc: sessions.startsAtUtc,
      lockAtUtc: sessions.lockAtUtc,
      grandPrixId: grandsPrix.id,
      grandPrixName: grandsPrix.name,
      grandPrixCountry: grandsPrix.country,
      userId: sessionScores.userId,
    })
    .from(sessionScores)
    .innerJoin(sessions, eq(sessions.id, sessionScores.sessionId))
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .innerJoin(
      pushSubscriptions,
      eq(pushSubscriptions.userId, sessionScores.userId),
    )
    .where(
      and(
        inArray(sessions.status, ["PROVISIONAL", "FINAL"]),
        gte(sessions.endsAtUtc, new Date(now.getTime() - SCORE_MAX_AGE_MS)),
      ),
    );
  for (const sessionId of new Set(scored.map((row) => row.id))) {
    const sent = await alreadySent("SCORE_READY", sessionId);
    for (const row of scored) {
      if (row.id !== sessionId || sent.has(row.userId)) continue;
      summary.scores += await deliver(
        row.userId,
        "SCORE_READY",
        sessionId,
        buildScoreReadyPush({ ...row, poleLockAtUtc: null }),
        { ttlSeconds: SCORE_TTL_SECONDS },
      );
    }
  }

  return summary;
}
