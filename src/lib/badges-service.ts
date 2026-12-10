import { and, desc, eq, inArray } from "drizzle-orm";

import {
  buildOfficialSessionResult,
  classifyStatus,
} from "./classification";
import {
  computeLeagueBadges,
  type BadgeMemberInput,
  type DriverResultStatus,
} from "./badges";
import { getDb } from "./db";
import {
  drivers,
  grandsPrix,
  leagueAwards,
  leagueMembers,
  leagues,
  predictions,
  sessionResults,
  sessionScores,
  sessions,
} from "./db/schema";
import { parseStoredResultPayload } from "./results/types";
import type { ScoreBreakdownLine } from "./scoring";

type Db = ReturnType<typeof getDb>;

function breakdownLines(value: unknown): ScoreBreakdownLine[] {
  if (!value || typeof value !== "object") return [];
  const lines = (value as { lines?: unknown }).lines;
  return Array.isArray(lines) ? (lines as ScoreBreakdownLine[]) : [];
}

/**
 * V1.5 §3.4 — recomputes every league award for a RACE, then freezes them when
 * the session is FINAL. Delete + insert in the caller's transaction keeps the
 * upsert idempotent and removes badges that became invalid.
 */
export async function recalculateLeagueAwards(
  executor: Db,
  sessionId: string,
  status: "PROVISIONAL" | "FINAL",
): Promise<number> {
  const [session] = await executor
    .select({
      id: sessions.id,
      type: sessions.type,
      grandPrixId: sessions.grandPrixId,
    })
    .from(sessions)
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!session || session.type !== "RACE") return 0;

  const [grandPrix] = await executor
    .select({ seasonId: grandsPrix.seasonId })
    .from(grandsPrix)
    .where(eq(grandsPrix.id, session.grandPrixId))
    .limit(1);
  if (!grandPrix) return 0;

  const leagueRows = await executor
    .select({ id: leagues.id })
    .from(leagues)
    .where(eq(leagues.seasonId, grandPrix.seasonId));
  if (leagueRows.length === 0) return 0;

  const leagueIds = leagueRows.map((league) => league.id);

  const [resultRow] = await executor
    .select()
    .from(sessionResults)
    .where(eq(sessionResults.sessionId, sessionId))
    .orderBy(desc(sessionResults.fetchedAt))
    .limit(1);

  // A cancelled session (or a session without any result) has no badges.
  if (!resultRow) {
    await executor
      .delete(leagueAwards)
      .where(eq(leagueAwards.sessionId, sessionId));
    return 0;
  }

  const payload = parseStoredResultPayload(resultRow.payloadJson);
  if (!payload) return 0;

  const official = buildOfficialSessionResult({
    sessionType: "RACE",
    rows: payload.rows,
    poleDriverExternalId: payload.poleDriverExternalId,
    fastestLapDataAvailable: payload.fastestLapDataAvailable,
  });

  const driverRows = await executor
    .select({ id: drivers.id, externalId: drivers.externalId })
    .from(drivers)
    .where(eq(drivers.seasonId, grandPrix.seasonId));
  const externalById = new Map(
    driverRows.map((driver) => [driver.id, driver.externalId]),
  );

  const predictionRows = await executor
    .select()
    .from(predictions)
    .where(eq(predictions.sessionId, sessionId));
  const predictionByUser = new Map(
    predictionRows.map((row) => [row.userId, row]),
  );

  const scoreRows = await executor
    .select({
      userId: sessionScores.userId,
      breakdownJson: sessionScores.breakdownJson,
    })
    .from(sessionScores)
    .where(eq(sessionScores.sessionId, sessionId));
  const linesByUser = new Map(
    scoreRows.map((row) => [row.userId, breakdownLines(row.breakdownJson)]),
  );

  const memberRows = await executor
    .select({ leagueId: leagueMembers.leagueId, userId: leagueMembers.userId })
    .from(leagueMembers)
    .where(inArray(leagueMembers.leagueId, leagueIds));

  const membersByLeague = new Map<string, string[]>();
  for (const row of memberRows) {
    const list = membersByLeague.get(row.leagueId) ?? [];
    list.push(row.userId);
    membersByLeague.set(row.leagueId, list);
  }

  const driverStatus: DriverResultStatus[] = payload.rows.map((row) => ({
    driverExternalId: row.driverExternalId,
    category: classifyStatus(row.status),
    lapsCompleted: row.lapsCompleted ?? null,
  }));

  const external = (driverId: string | null): string | null =>
    driverId ? (externalById.get(driverId) ?? null) : null;

  let inserted = 0;
  const now = new Date();

  for (const leagueId of leagueIds) {
    // Removing first guarantees that no stale badge survives a recalculation.
    await executor
      .delete(leagueAwards)
      .where(
        and(
          eq(leagueAwards.leagueId, leagueId),
          eq(leagueAwards.sessionId, sessionId),
        ),
      );

    const members: BadgeMemberInput[] = [];
    for (const userId of membersByLeague.get(leagueId) ?? []) {
      const prediction = predictionByUser.get(userId);
      if (!prediction) continue;

      members.push({
        userId,
        submittedAtUtc: prediction.submittedAtUtc,
        picks: {
          p1: external(prediction.p1DriverId),
          p2: external(prediction.p2DriverId),
          p3: external(prediction.p3DriverId),
          pole: external(prediction.poleDriverId),
          fastest_lap: external(prediction.fastestLapDriverId),
          dnf: external(prediction.dnfDriverId),
        },
        lines: linesByUser.get(userId) ?? [],
      });
    }

    const awards = computeLeagueBadges({
      members,
      podium: official.podium,
      driverStatus,
    });

    if (awards.length === 0) continue;

    await executor.insert(leagueAwards).values(
      awards.map((award) => ({
        leagueId,
        sessionId,
        badgeType: award.badgeType,
        userId: award.userId,
        valueJson: award.valueJson,
        status,
        awardedAtUtc: now,
      })),
    );
    inserted += awards.length;
  }

  return inserted;
}
