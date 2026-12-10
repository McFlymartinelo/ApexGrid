import { and, asc, eq, sql } from "drizzle-orm";

import { buildAdminResultDrivers } from "./admin-drivers";
import { classifyStatus } from "./classification";
import { getDb } from "./db";
import {
  circuitInsights,
  driverOdds,
  drivers,
  grandsPrix,
  paddockDuels,
  seasons,
  sessionScores,
  sessions,
} from "./db/schema";
import {
  parseGridPenalties,
  parseLast3Winners,
} from "./paddock-view";
import { getEffectiveStatus } from "./session-status";
import { getLatestStoredResult } from "./results/service";
import type {
  AdminOddsRow,
  AdminPaddockView,
  AdminResultView,
  AdminSessionOption,
  AdminView,
} from "./admin-types";
import type { WeekendDriver, WeekendOdds } from "./weekend-types";

export async function getAdminView(
  requestedSessionId?: string,
  now: Date = new Date(),
): Promise<AdminView | null> {
  const db = getDb();

  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) return null;

  const rows = await db
    .select({
      id: sessions.id,
      grandPrixId: sessions.grandPrixId,
      type: sessions.type,
      status: sessions.status,
      startsAtUtc: sessions.startsAtUtc,
      endsAtUtc: sessions.endsAtUtc,
      lockAtUtc: sessions.lockAtUtc,
      oddsPublishedAt: sessions.oddsPublishedAt,
      openf1SessionKey: sessions.openf1SessionKey,
      round: grandsPrix.round,
      grandPrixName: grandsPrix.name,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(eq(grandsPrix.seasonId, season.id))
    .orderBy(asc(sessions.startsAtUtc));

  if (rows.length === 0) return null;

  const options: AdminSessionOption[] = rows.map((row) => ({
    id: row.id,
    grandPrixId: row.grandPrixId,
    grandPrixName: row.grandPrixName,
    round: row.round,
    type: row.type,
    status: row.status,
    effectiveStatus: getEffectiveStatus(
      {
        status: row.status,
        lockAtUtc: row.lockAtUtc,
        startsAtUtc: row.startsAtUtc,
        endsAtUtc: row.endsAtUtc,
        liveEnabled: row.openf1SessionKey !== null,
      },
      now,
    ),
    oddsPublished: row.oddsPublishedAt !== null,
    startsAtUtc: row.startsAtUtc.toISOString(),
    lockAtUtc: row.lockAtUtc.toISOString(),
  }));

  const selected =
    options.find((option) => option.id === requestedSessionId) ??
    options.find(
      (option) =>
        new Date(option.startsAtUtc).getTime() >= now.getTime() - 2 * 3600_000,
    ) ??
    options[options.length - 1]!;

  const driverRows = await db
    .select()
    .from(drivers)
    .where(eq(drivers.seasonId, season.id))
    .orderBy(asc(drivers.teamName), asc(drivers.fullName));

  const seasonDrivers: WeekendDriver[] = driverRows.map((driver) => ({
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
  const activeDrivers = seasonDrivers.filter((driver) => driver.isActive);

  const oddsRows = await db
    .select()
    .from(driverOdds)
    .where(eq(driverOdds.sessionId, selected.id));

  const oddsByDriver = new Map(
    oddsRows.map((row) => [row.driverId, row]),
  );

  const adminOdds: AdminOddsRow[] = activeDrivers.map((driver) => {
    const row = oddsByDriver.get(driver.id);
    const odds: WeekendOdds | null = row
      ? {
          driverExternalId: driver.externalId,
          podiumOdd: row.podiumOdd,
          poleOdd: row.poleOdd,
          fastestLapOdd: row.fastestLapOdd,
          dnfOdd: row.dnfOdd,
        }
      : null;
    return { driver, odds };
  });

  const latest = await getLatestStoredResult(selected.id);
  let result: AdminResultView | null = null;

  if (latest) {
    const rowsByPosition = new Map<number, string>();
    let fastestLap: string | null = null;
    const dnf: string[] = [];

    for (const row of latest.payload.rows) {
      if (row.position !== null && row.position >= 1 && row.position <= 3) {
        rowsByPosition.set(row.position, row.driverExternalId);
      }
      if (row.fastestLapRank === 1) fastestLap = row.driverExternalId;
      if (classifyStatus(row.status) !== "FINISHER") {
        dnf.push(row.driverExternalId);
      }
    }

    result = {
      source: latest.source,
      hash: latest.resultsHash,
      fetchedAtIso: latest.fetchedAt.toISOString(),
      podium: [
        rowsByPosition.get(1) ?? null,
        rowsByPosition.get(2) ?? null,
        rowsByPosition.get(3) ?? null,
      ],
      pole: latest.payload.poleDriverExternalId,
      fastestLap,
      dnf,
      events: latest.payload.events ?? null,
    };
  }

  const [grandPrix] = await db
    .select({ circuitExternalId: grandsPrix.circuitExternalId })
    .from(grandsPrix)
    .where(eq(grandsPrix.id, selected.grandPrixId))
    .limit(1);
  const circuitKey = grandPrix?.circuitExternalId ?? null;

  let duel: AdminPaddockView["duel"] = null;
  if (selected.type === "RACE") {
    const [duelRow] = await db
      .select()
      .from(paddockDuels)
      .where(eq(paddockDuels.sessionId, selected.id))
      .limit(1);
    if (duelRow) {
      const driverA = driverRows.find((row) => row.id === duelRow.driverAId);
      const driverB = driverRows.find((row) => row.id === duelRow.driverBId);
      if (driverA && driverB) {
        duel = {
          driverAExternalId: driverA.externalId,
          driverBExternalId: driverB.externalId,
          teamName: duelRow.teamName,
        };
      }
    }
  }

  const [insightRow] = circuitKey
    ? await db
        .select()
        .from(circuitInsights)
        .where(eq(circuitInsights.circuitKey, circuitKey))
        .limit(1)
    : [];

  const paddockInsights = {
    lastWinners: parseLast3Winners(insightRow?.last3WinnersJson ?? null),
    safetyCarRatePct: insightRow?.safetyCarRatePct ?? null,
    gridPenalties: parseGridPenalties(
      insightRow?.knownGridPenaltiesJson ?? null,
    ),
  };

  const paddock: AdminPaddockView = {
    duel,
    editable: selected.status === "LOCKED" && !selected.oddsPublished,
    circuitKey,
    insights: circuitKey ? paddockInsights : null,
  };

  const [scoreCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sessionScores)
    .where(eq(sessionScores.sessionId, selected.id));

  // The result panel must always be able to resolve the drivers stored in the
  // session result (podium, pole, fastest lap, DNF), even when one of them is
  // no longer flagged active after a partial sync.
  const referencedDriverIds = latest
    ? [
        ...latest.payload.rows.map((row) => row.driverExternalId),
        latest.payload.poleDriverExternalId,
      ]
    : [];

  return {
    seasonYear: season.year,
    sessions: options,
    selected,
    drivers: buildAdminResultDrivers(seasonDrivers, referencedDriverIds),
    oddsRows: adminOdds,
    result,
    scoreCount: scoreCountRow?.count ?? 0,
    paddock,
  };
}
