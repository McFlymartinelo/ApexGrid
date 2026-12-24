import { and, asc, desc, eq, inArray } from "drizzle-orm";

import { buildOfficialSessionResult } from "./classification";
import { getDb } from "./db";
import {
  circuitInsights,
  driverOdds,
  drivers,
  grandsPrix,
  paddockDuels,
  paddockPicks,
  predictions,
  scoreAdjustments,
  seasonJokers,
  seasons,
  sessionScores,
  sessionResults,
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
  JOKER_TYPES,
  buildJokerView,
} from "./jokers";
import {
  checkPredictionWrite,
  getEffectiveStatus,
} from "./session-status";
import { getSeasonVersion } from "./season-version";
import { computeStreakBefore } from "./streak-service";
import { streakMultiplierPct } from "./streak";
import { hasLateSwapWindow, lateSwapCloseAt } from "./late-swap";
import { parseStoredResultPayload, type StoredResultPayload } from "./results/types";
import { getCircuitBriefing, getSessionAnalysis } from "./race-intelligence/service";
import {
  buildPaddockDistribution,
  canRevealPaddock,
  parseGridPenalties,
  parseLast3Winners,
} from "./paddock-view";
import type {
  PaddockDistributionView,
  SessionScoreView,
  WeekendDriver,
  WeekendExtraSessionView,
  WeekendJokerView,
  WeekendOfficialResultView,
  WeekendPracticeRow,
  WeekendSessionView,
  WeekendView,
} from "./weekend-types";
import { poleLockAt } from "./pole-lock";
import { parseExtraSessionsJson } from "./practice-types";

function toIso(date: Date): string {
  return date.toISOString();
}

/**
 * Reads the stored free-practice/shootout schedule and results. Invalid
 * entries are dropped so a malformed JSON payload never breaks the page.
 */
export function parseWeekendExtraSessions(
  value: unknown,
  headshotByNumber: ReadonlyMap<number, string | null> = new Map(),
): WeekendExtraSessionView[] {
  return parseExtraSessionsJson(value).map((session) => ({
    type: session.type,
    startsAtUtc: session.startsAtUtc,
    endsAtUtc: session.endsAtUtc,
    result: session.result
      ? {
          ...session.result,
          rows: session.result.rows.map(
            (row): WeekendPracticeRow => ({
              ...row,
              headshotUrl:
                row.driverNumber === null
                  ? null
                  : (headshotByNumber.get(row.driverNumber) ?? null),
            }),
          ),
        }
      : null,
  }));
}

export function buildWeekendOfficialResultView(
  payload: StoredResultPayload,
  driverByExternal: ReadonlyMap<string, WeekendDriver>,
): WeekendOfficialResultView {
  const official = buildOfficialSessionResult({
    sessionType: payload.sessionType,
    rows: payload.rows,
    poleDriverExternalId: payload.poleDriverExternalId,
    fastestLapDataAvailable: payload.fastestLapDataAvailable,
  });

  const podium = official.podium.flatMap((externalId, index) => {
    const driver = externalId ? driverByExternal.get(externalId) : undefined;
    return driver
      ? [{ position: (index + 1) as 1 | 2 | 3, driver }]
      : [];
  });

  const classification = payload.rows
    .flatMap((row) => {
      const driver = driverByExternal.get(row.driverExternalId);
      if (!driver) return [];
      return [
        {
          position: official.positionsByDriver[row.driverExternalId] ?? null,
          driver,
          category:
            official.categoriesByDriver[row.driverExternalId] ?? "FINISHER",
          lapsCompleted:
            official.lapsCompletedByDriver[row.driverExternalId] ?? null,
        },
      ];
    })
    .sort(
      (a, b) =>
        (a.position ?? Number.MAX_SAFE_INTEGER) -
          (b.position ?? Number.MAX_SAFE_INTEGER) ||
        a.driver.fullName.localeCompare(b.driver.fullName, "fr"),
    );

  const poleDriver = official.poleDriverExternalId
    ? (driverByExternal.get(official.poleDriverExternalId) ?? null)
    : null;
  const fastestLapDriver = official.fastestLapWinnerDriverId
    ? (driverByExternal.get(official.fastestLapWinnerDriverId) ?? null)
    : null;
  const nonFinishers = official.nonFinishers.flatMap((externalId) => {
    const driver = driverByExternal.get(externalId);
    return driver ? [driver] : [];
  });

  return {
    podium,
    poleDriver,
    fastestLapDriver,
    nonFinishers,
    classification,
  };
}

function readLateSwapDetail(
  payload: unknown,
  codeById: Map<string, string>,
): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as {
    slot?: unknown;
    old_driver_id?: unknown;
    new_driver_id?: unknown;
  };
  if (value.slot !== "p1" && value.slot !== "p2" && value.slot !== "p3") {
    return null;
  }
  if (
    typeof value.old_driver_id !== "string" ||
    typeof value.new_driver_id !== "string"
  ) {
    return null;
  }
  const oldCode = codeById.get(value.old_driver_id);
  const newCode = codeById.get(value.new_driver_id);
  if (!oldCode || !newCode) return null;
  return `${value.slot.toUpperCase()} · ${oldCode} → ${newCode}`;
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
    p4: external(row.p4DriverId),
    p5: external(row.p5DriverId),
    p6: external(row.p6DriverId),
    p7: external(row.p7DriverId),
    p8: external(row.p8DriverId),
    p9: external(row.p9DriverId),
    p10: external(row.p10DriverId),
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

  let season: typeof seasons.$inferSelect | undefined;

  // An explicit ?gp= can point at a demo season: use that Grand Prix's own
  // season so shared links keep working even though it is not the active one.
  if (grandPrixId) {
    const [requestedGp] = await db
      .select({ seasonId: grandsPrix.seasonId })
      .from(grandsPrix)
      .where(eq(grandsPrix.id, grandPrixId))
      .limit(1);

    if (requestedGp) {
      season = (
        await db
          .select()
          .from(seasons)
          .where(eq(seasons.id, requestedGp.seasonId))
          .limit(1)
      )[0];
    }
  }

  if (!season) {
    const [activeSeason] = await db
      .select()
      .from(seasons)
      .where(eq(seasons.isActive, true))
      .limit(1);

    season =
      activeSeason ??
      (
        await db.select().from(seasons).orderBy(desc(seasons.year)).limit(1)
      )[0];
  }

  if (!season) return null;
  const version = await getSeasonVersion(season.year, now);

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
  const externalByDbId = new Map(
    driverRows.map((driver) => [driver.id, driver.externalId]),
  );
  const driverByExternal = new Map(
    driverRows.map((driver) => [driver.externalId, driver]),
  );

  // V2 Lot A — Paddock is attached to the weekend's RACE only.
  const raceSessionRow =
    sessionRows.find((row) => row.type === "RACE") ?? null;

  const [paddockDuelRow] = raceSessionRow
    ? await db
        .select()
        .from(paddockDuels)
        .where(eq(paddockDuels.sessionId, raceSessionRow.id))
        .limit(1)
    : [];

  const duelDriverA = paddockDuelRow
    ? driverByDbId.get(paddockDuelRow.driverAId)
    : undefined;
  const duelDriverB = paddockDuelRow
    ? driverByDbId.get(paddockDuelRow.driverBId)
    : undefined;
  const paddockDuel =
    duelDriverA && duelDriverB
      ? {
          driverAExternalId: duelDriverA.externalId,
          driverBExternalId: duelDriverB.externalId,
          teamName: paddockDuelRow!.teamName,
        }
      : null;

  const [viewerPaddockRow] = raceSessionRow
    ? await db
        .select()
        .from(paddockPicks)
        .where(
          and(
            eq(paddockPicks.userId, viewerId),
            eq(paddockPicks.sessionId, raceSessionRow.id),
          ),
        )
        .limit(1)
    : [];

  const paddockRevealed = raceSessionRow
    ? canRevealPaddock(raceSessionRow, now)
    : false;

  let paddockDistribution: PaddockDistributionView | null = null;
  if (raceSessionRow && paddockRevealed) {
    const allPaddockRows = await db
      .select({
        duelDriverId: paddockPicks.duelDriverId,
        safetyCarDeployed: paddockPicks.safetyCarDeployed,
        dnfBucket: paddockPicks.dnfBucket,
      })
      .from(paddockPicks)
      .where(eq(paddockPicks.sessionId, raceSessionRow.id));
    paddockDistribution = buildPaddockDistribution(
      allPaddockRows,
      externalByDbId,
    );
  }

  const [insightRow] = grandPrix.circuitExternalId
    ? await db
        .select()
        .from(circuitInsights)
        .where(eq(circuitInsights.circuitKey, grandPrix.circuitExternalId))
        .limit(1)
    : [];

  const circuitInsightsView = {
    lastWinners: parseLast3Winners(insightRow?.last3WinnersJson ?? null),
    safetyCarRatePct: insightRow?.safetyCarRatePct ?? null,
    gridPenalties: parseGridPenalties(
      insightRow?.knownGridPenaltiesJson ?? null,
    ),
  };

  const weekendDrivers: WeekendDriver[] = driverRows.map((driver) => ({
    id: driver.id,
    externalId: driver.externalId,
    code: driver.code,
    number: driver.number,
    fullName: driver.fullName,
    teamName: driver.teamName,
    teamColorHex: driver.teamColorHex,
    headshotUrl: driver.headshotUrl,
    isActive: driver.isActive,
  }));

  const headshotByNumber = new Map<number, string | null>();
  for (const driver of driverRows) {
    if (driver.number !== null) {
      headshotByNumber.set(driver.number, driver.headshotUrl);
    }
  }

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

  const resultRows = await db
    .select({
      sessionId: sessionResults.sessionId,
      payload: sessionResults.payloadJson,
      fetchedAt: sessionResults.fetchedAt,
    })
    .from(sessionResults)
    .where(inArray(sessionResults.sessionId, sessionIds))
    .orderBy(asc(sessionResults.fetchedAt));

  const latestResultBySession = new Map<string, unknown>();
  for (const row of resultRows) {
    latestResultBySession.set(row.sessionId, row.payload);
  }

  const adjustmentRows = await db
    .select({
      sessionId: scoreAdjustments.sessionId,
      oldPoints: scoreAdjustments.oldPoints,
      newPoints: scoreAdjustments.newPoints,
      delta: scoreAdjustments.delta,
      reason: scoreAdjustments.reason,
      createdAtUtc: scoreAdjustments.createdAtUtc,
    })
    .from(scoreAdjustments)
    .where(
      and(
        eq(scoreAdjustments.userId, viewerId),
        inArray(scoreAdjustments.sessionId, sessionIds),
      ),
    )
    .orderBy(desc(scoreAdjustments.createdAtUtc));

  const adjustmentBySession = new Map<
    string,
    WeekendSessionView["adjustment"]
  >();
  for (const row of adjustmentRows) {
    if (adjustmentBySession.has(row.sessionId)) continue;
    adjustmentBySession.set(row.sessionId, {
      oldPoints: row.oldPoints,
      newPoints: row.newPoints,
      delta: row.delta,
      reason: row.reason,
      createdAtUtc: toIso(row.createdAtUtc),
    });
  }

  const sortedSessions = [...sessionRows].sort(
    (a, b) => a.startsAtUtc.getTime() - b.startsAtUtc.getTime(),
  );

  const requested = sortedSessions.find(
    (row) => row.type === selectedType,
  )?.type;
  const selectedSessionType: SessionType =
    requested ??
    sortedSessions.find((row) => row.type === "RACE")?.type ??
    sortedSessions[0]!.type;

  // V3 — one enriched-session read per page load, never per session.
  const [briefing, analysis] = await Promise.all([
    getCircuitBriefing(grandPrix.circuitExternalId),
    getSessionAnalysis(
      sortedSessions.find((row) => row.type === selectedSessionType)!.id,
    ),
  ]);

  const sessionViews: WeekendSessionView[] = sortedSessions.map((row) => {
    const poleLock = poleLockAt({
      type: row.type,
      sessions: sortedSessions,
      extraSessionsJson: grandPrix.extraSessionsJson,
    });
    const liveEnabled = row.openf1SessionKey !== null;
    const effectiveStatus = getEffectiveStatus(
      {
        status: row.status,
        lockAtUtc: row.lockAtUtc,
        startsAtUtc: row.startsAtUtc,
        endsAtUtc: row.endsAtUtc,
        liveEnabled,
      },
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
      const breakdown = scoreRow.breakdownJson as
        | Partial<SessionScoreBreakdown>
        | null;
      score = {
        status: scoreRow.status,
        total: scoreRow.pointsAwarded,
        complete: breakdown?.complete ?? true,
        lines: Array.isArray(breakdown?.lines) ? breakdown.lines : [],
        version: breakdown?.version ?? 1,
        subtotal: breakdown?.subtotal ?? scoreRow.pointsAwarded,
        jokers: breakdown?.jokers ?? null,
        streak: breakdown?.streak ?? null,
      };
    }

    let officialResult: WeekendOfficialResultView | null = null;
    if (effectiveStatus === "PROVISIONAL" || effectiveStatus === "FINAL") {
      const payload = parseStoredResultPayload(
        latestResultBySession.get(row.id),
      );
      if (payload) {
        officialResult = buildWeekendOfficialResultView(
          payload,
          driverByExternal,
        );
      }
    }

    const canEdit =
      checkPredictionWrite(
        {
          status: row.status,
          lockAtUtc: row.lockAtUtc,
          startsAtUtc: row.startsAtUtc,
          endsAtUtc: row.endsAtUtc,
          liveEnabled,
        },
        now,
      ).writable && row.oddsPublishedAt !== null;

    return {
      id: row.id,
      type: row.type,
      label: SESSION_LABELS[row.type],
      startsAtUtc: toIso(row.startsAtUtc),
      endsAtUtc: toIso(row.endsAtUtc),
      lockAtUtc: toIso(row.lockAtUtc),
      poleLockAtUtc: poleLock ? toIso(poleLock) : null,
      revealAtUtc: toIso(row.revealAtUtc),
      status: effectiveStatus,
      storedStatus: row.status,
      oddsPublished: row.oddsPublishedAt !== null,
      availableBets: SESSION_BETS[row.type],
      odds: sessionOdds,
      prediction,
      potential,
      score,
      officialResult,
      adjustment: adjustmentBySession.get(row.id) ?? null,
      canEdit,
      paddock:
        row.type === "RACE"
          ? {
              duel: paddockDuel,
              pick: viewerPaddockRow
                ? {
                    duelDriverExternalId: viewerPaddockRow.duelDriverId
                      ? (externalByDbId.get(viewerPaddockRow.duelDriverId) ??
                        null)
                      : null,
                    safetyCarDeployed: viewerPaddockRow.safetyCarDeployed,
                    dnfBucket: viewerPaddockRow.dnfBucket,
                    updatedAtUtc: toIso(viewerPaddockRow.updatedAtUtc),
                  }
                : null,
              canEdit,
              revealed: paddockRevealed,
              distribution: paddockDistribution,
              insights: circuitInsightsView,
            }
          : null,
      analysis: row.type === selectedSessionType ? analysis : null,
    };
  });

  const selectedSession =
    sessionViews.find((view) => view.type === selectedSessionType) ??
    sessionViews[0]!;

  const jokerRows = await db
    .select({
      type: seasonJokers.type,
      usedOnSessionId: seasonJokers.usedOnSessionId,
      activatedAtUtc: seasonJokers.activatedAtUtc,
      payloadJson: seasonJokers.payloadJson,
      usedSessionType: sessions.type,
      usedGrandPrixName: grandsPrix.name,
    })
    .from(seasonJokers)
    .leftJoin(sessions, eq(sessions.id, seasonJokers.usedOnSessionId))
    .leftJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .where(
      and(
        eq(seasonJokers.userId, viewerId),
        eq(seasonJokers.seasonId, season.id),
      ),
    );

  const usageByType = new Map(jokerRows.map((row) => [row.type, row]));
  const anotherJokerActiveHere = jokerRows.some(
    (row) => row.usedOnSessionId === selectedSession.id,
  );
  const codeById = new Map(
    weekendDrivers.map((driver) => [driver.id, driver.code]),
  );
  const lateSwapCloseAtUtc =
    selectedSession.type === "RACE"
      ? toIso(lateSwapCloseAt(new Date(selectedSession.startsAtUtc)))
      : null;

  const raceRow = sortedSessions.find((row) => row.type === "RACE");
  // The late swap is only shown where it can be used, or where it was.
  const jokerTypes = JOKER_TYPES.filter(
    (type) =>
      type !== "UNDERCUT_LATE_SWAP" ||
      Boolean(usageByType.get(type)?.usedOnSessionId) ||
      (raceRow !== undefined && hasLateSwapWindow(raceRow)),
  );

  const jokers: WeekendJokerView[] = jokerTypes.map((type) => {
    const usage = usageByType.get(type);
    const view = buildJokerView({
      type,
      sessionId: selectedSession.id,
      sessionType: selectedSession.type,
      status: selectedSession.storedStatus,
      lockAtUtc: new Date(selectedSession.lockAtUtc),
      startsAtUtc: new Date(selectedSession.startsAtUtc),
      now,
      hasPrediction: selectedSession.prediction !== null,
      usedOnSessionId: usage?.usedOnSessionId ?? null,
      otherJokerOnSession:
        anotherJokerActiveHere &&
        usage?.usedOnSessionId !== selectedSession.id,
    });

    return {
      ...view,
      usedOnSessionLabel: usage?.usedSessionType
        ? SESSION_LABELS[usage.usedSessionType]
        : null,
      usedOnGrandPrixName: usage?.usedGrandPrixName ?? null,
      activatedAtUtc: usage?.activatedAtUtc ? toIso(usage.activatedAtUtc) : null,
      lateSwapDetail:
        type === "UNDERCUT_LATE_SWAP"
          ? readLateSwapDetail(usage?.payloadJson, codeById)
          : null,
      lateSwapCloseAtUtc,
    };
  });

  const raceSession = sessionViews.find((view) => view.type === "RACE");
  const streakRaces = raceSession
    ? await computeStreakBefore(db, viewerId, season.id, grandPrix.round)
    : null;
  const streak =
    streakRaces === null
      ? null
      : {
          races: streakRaces,
          percentage: streakMultiplierPct(streakRaces),
          grandPrixId: grandPrix.id,
        };

  return {
    grandPrix: {
      id: grandPrix.id,
      round: grandPrix.round,
      name: grandPrix.name,
      circuitName: grandPrix.circuitName,
      circuitExternalId: grandPrix.circuitExternalId,
      country: grandPrix.country,
      timezone: grandPrix.timezone,
      startsAtUtc: toIso(grandPrix.startsAtUtc),
      endsAtUtc: toIso(grandPrix.endsAtUtc),
    },
    seasonYear: season.year,
    version,
    totalRounds: gpRows.length,
    drivers: weekendDrivers,
    sessions: sessionViews,
    extraSessions: parseWeekendExtraSessions(
      grandPrix.extraSessionsJson,
      headshotByNumber,
    ),
    selectedSessionType,
    jokers,
    streak,
    briefing,
    circuitInsights: circuitInsightsView,
  };
}
