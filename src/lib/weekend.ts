import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { getDb } from "./db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  predictions,
  seasons,
  sessionScores,
  sessions,
} from "./db/schema";
import {
  EMPTY_PICKS,
  type DraftPicks,
} from "./grid-picks";
import {
  SESSION_BETS,
  SESSION_LABELS,
  type SessionType,
} from "./domain";
import {
  computePotentialScore,
  type SessionScoreBreakdown,
} from "./scoring";
import {
  checkPredictionWrite,
  getEffectiveStatus,
} from "./session-status";
import type {
  SessionScoreView,
  WeekendDriver,
  WeekendSessionView,
  WeekendView,
} from "./weekend-types";

const SESSION_ORDER: Record<SessionType, number> = {
  QUALIFYING: 0,
  SPRINT: 1,
  RACE: 2,
};

function toIso(date: Date): string {
  return date.toISOString();
}

function picksFromRow(
  row: typeof predictions.$inferSelect,
  driverByDbId: Map<string, typeof drivers.$inferSelect>,
): DraftPicks {
  const external = (driverId: string | null): string | null =>
    driverId ? (driverByDbId.get(driverId)?.externalId ?? null) : null;

  return {
    p1: external(row.p1DriverId),
    p2: external(row.p2DriverId),
    p3: external(row.p3DriverId),
    pole: external(row.poleDriverId),
    fastest_lap: external(row.fastestLapDriverId),
    dnf: external(row.dnfDriverId),
  };
}

/**
 * Loads the weekend to display: the next Grand Prix whose race has not ended,
 * or the last one of the active season. Returns null when the seed/sync did
 * not populate anything yet.
 */
export async function getWeekendView(
  viewerId: string,
  selectedType?: string,
  now: Date = new Date(),
  grandPrixId?: string,
): Promise<WeekendView | null> {
  const db = getDb();

  const [activeSeason] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);

  const season =
    activeSeason ??
    (
      await db.select().from(seasons).orderBy(desc(seasons.year)).limit(1)
    )[0];

  if (!season) return null;

  const gpRows = await db
    .select()
    .from(grandsPrix)
    .where(eq(grandsPrix.seasonId, season.id))
    .orderBy(asc(grandsPrix.round));

  if (gpRows.length === 0) return null;

  const grandPrix =
    (grandPrixId
      ? gpRows.find((row) => row.id === grandPrixId)
      : undefined) ??
    gpRows.find((row) => row.endsAtUtc.getTime() >= now.getTime()) ??
    gpRows[gpRows.length - 1]!;

  const sessionRows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.grandPrixId, grandPrix.id))
    .orderBy(asc(sessions.startsAtUtc));

  if (sessionRows.length === 0) return null;

  const sessionIds = sessionRows.map((row) => row.id);

  const driverRows = await db
    .select()
    .from(drivers)
    .where(eq(drivers.seasonId, season.id))
    .orderBy(asc(drivers.fullName));

  const driverByDbId = new Map(driverRows.map((driver) => [driver.id, driver]));

  const weekendDrivers: WeekendDriver[] = driverRows.map((driver) => ({
    id: driver.id,
    externalId: driver.externalId,
    code: driver.code,
    number: driver.number,
    fullName: driver.fullName,
    teamName: driver.teamName,
    teamColorHex: driver.teamColorHex,
    isActive: driver.isActive,
  }));

  const oddsRows = await db
    .select({
      sessionId: driverOdds.sessionId,
      driverId: driverOdds.driverId,
      podiumOdd: driverOdds.podiumOdd,
      poleOdd: driverOdds.poleOdd,
      fastestLapOdd: driverOdds.fastestLapOdd,
      dnfOdd: driverOdds.dnfOdd,
    })
    .from(driverOdds)
    .where(inArray(driverOdds.sessionId, sessionIds));

  const oddsBySession = new Map<string, WeekendSessionView["odds"]>();
  for (const row of oddsRows) {
    const driver = driverByDbId.get(row.driverId);
    if (!driver) continue;
    const list = oddsBySession.get(row.sessionId) ?? [];
    list.push({
      driverExternalId: driver.externalId,
      podiumOdd: row.podiumOdd,
      poleOdd: row.poleOdd,
      fastestLapOdd: row.fastestLapOdd,
      dnfOdd: row.dnfOdd,
    });
    oddsBySession.set(row.sessionId, list);
  }

  const predictionRows = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.userId, viewerId),
        inArray(predictions.sessionId, sessionIds),
      ),
    );

  const predictionBySession = new Map(
    predictionRows.map((row) => [row.sessionId, row]),
  );

  const scoreRows = await db
    .select()
    .from(sessionScores)
    .where(
      and(
        eq(sessionScores.userId, viewerId),
        inArray(sessionScores.sessionId, sessionIds),
      ),
    );

  const scoreBySession = new Map(
    scoreRows.map((row) => [row.sessionId, row]),
  );

  const sortedSessions = [...sessionRows].sort(
    (a, b) => SESSION_ORDER[a.type] - SESSION_ORDER[b.type],
  );

  const requested = sortedSessions.find(
    (row) => row.type === selectedType,
  )?.type;
  const selectedSessionType: SessionType =
    requested ??
    sortedSessions.find((row) => row.type === "RACE")?.type ??
    sortedSessions[0]!.type;

  const sessionViews: WeekendSessionView[] = sortedSessions.map((row) => {
    const effectiveStatus = getEffectiveStatus(
      { status: row.status, lockAtUtc: row.lockAtUtc },
      now,
    );
    const predictionRow = predictionBySession.get(row.id);
    const prediction = predictionRow
      ? picksFromRow(predictionRow, driverByDbId)
      : null;

    const sessionOdds = oddsBySession.get(row.id) ?? [];
    const potential = computePotentialScore({
      sessionType: row.type,
      picks: prediction ?? EMPTY_PICKS,
      odds: sessionOdds,
    });

    let score: SessionScoreView | null = null;
    const scoreRow = scoreBySession.get(row.id);
    if (
      scoreRow &&
      (effectiveStatus === "PROVISIONAL" || effectiveStatus === "FINAL")
    ) {
      const breakdown = scoreRow.breakdownJson as SessionScoreBreakdown | null;
      score = {
        status: scoreRow.status,
        total: scoreRow.pointsAwarded,
        complete: breakdown?.complete ?? true,
        lines: Array.isArray(breakdown?.lines) ? breakdown.lines : [],
      };
    }

    return {
      id: row.id,
      type: row.type,
      label: SESSION_LABELS[row.type],
      startsAtUtc: toIso(row.startsAtUtc),
      endsAtUtc: toIso(row.endsAtUtc),
      lockAtUtc: toIso(row.lockAtUtc),
      revealAtUtc: toIso(row.revealAtUtc),
      status: effectiveStatus,
      storedStatus: row.status,
      oddsPublished: row.oddsPublishedAt !== null,
      availableBets: SESSION_BETS[row.type],
      odds: sessionOdds,
      prediction,
      potential,
      score,
      canEdit:
        checkPredictionWrite(
          { status: row.status, lockAtUtc: row.lockAtUtc },
          now,
        ).writable && row.oddsPublishedAt !== null,
    };
  });

  return {
    grandPrix: {
      id: grandPrix.id,
      round: grandPrix.round,
      name: grandPrix.name,
      circuitName: grandPrix.circuitName,
      country: grandPrix.country,
      timezone: grandPrix.timezone,
      startsAtUtc: toIso(grandPrix.startsAtUtc),
      endsAtUtc: toIso(grandPrix.endsAtUtc),
    },
    seasonYear: season.year,
    totalRounds: gpRows.length,
    drivers: weekendDrivers,
    sessions: sessionViews,
    selectedSessionType,
  };
}
