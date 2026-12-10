import { asc, eq } from "drizzle-orm";

import { getDb } from "../db";
import { grandsPrix, seasons, sessionResults, sessions } from "../db/schema";
import { processSessionResults } from "../results/fetch-service";
import { getLatestStoredResult } from "../results/service";
import { syncCalendar } from "./calendar-sync";
import { repairLegacyDriverIds } from "./driver-repair";
import { syncStandings, type StandingsSyncResult } from "./standings-sync";

export type ResyncResult = {
  seasonYear: number;
  drivers: number;
  merged: number;
  renamed: number;
  /** Sessions whose stored result was fetched again. */
  reparsed: number;
  /** FINAL sessions whose frozen score was recalculated. */
  recalculatedFinal: number;
  protectedFinal: number;
  unknownDrivers: string[];
  standings: StandingsSyncResult | null;
  warnings: string[];
};

/**
 * Retroactive repair used by the admin button and `npm run db:resync`:
 *   1. re-upsert the season's drivers with their exact Jolpica `driverId`;
 *   2. merge legacy ids (`verstappen` → `max_verstappen`) and re-point
 *      predictions/odds;
 *   3. refresh the official standings;
 *   4. re-fetch every stored result and recalculate the scores.
 *
 * FINAL sessions are re-read without being reopened: their scores stay FINAL.
 */
export async function resyncDriversAndResults(
  seasonYear?: number,
): Promise<ResyncResult> {
  const db = getDb();
  const [activeSeason] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);

  const targetYear =
    seasonYear ??
    activeSeason?.year ??
    Number(process.env.SEASON_YEAR ?? new Date().getUTCFullYear());

  const calendar = await syncCalendar(targetYear);

  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.year, targetYear))
    .limit(1);

  if (!season) {
    return {
      seasonYear: targetYear,
      drivers: 0,
      merged: 0,
      renamed: 0,
      reparsed: 0,
      recalculatedFinal: 0,
      protectedFinal: 0,
      unknownDrivers: [],
      standings: null,
      warnings: [
        ...calendar.warnings,
        `Season ${targetYear} does not exist after the calendar sync.`,
      ],
    };
  }

  const repair = await repairLegacyDriverIds(season.id);
  const warnings: string[] = [...calendar.warnings, ...repair.warnings];
  const standings = await syncStandings(targetYear).catch((error: unknown) => {
    warnings.push(
      `Standings sync failed: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
    return null;
  });
  if (standings) warnings.push(...standings.warnings);

  const importedRows = await db
    .selectDistinct({ sessionId: sessionResults.sessionId })
    .from(sessionResults);
  const imported = new Set(importedRows.map((row) => row.sessionId));

  const sessionRows = await db
    .select({
      id: sessions.id,
      status: sessions.status,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(eq(grandsPrix.seasonId, season.id))
    .orderBy(asc(grandsPrix.round), asc(sessions.startsAtUtc));

  let reparsed = 0;
  let recalculatedFinal = 0;
  let protectedFinal = 0;
  const unknownDrivers = new Set<string>();

  for (const session of sessionRows) {
    if (!imported.has(session.id)) continue;

    // A manual admin correction must never be overwritten by the re-fetch.
    const latest = await getLatestStoredResult(session.id);
    if (latest?.source === "MANUAL") {
      warnings.push(
        `Session ${session.id} keeps its manual admin result (not re-fetched).`,
      );
      continue;
    }

    const outcome = await processSessionResults(session.id, {
      force: true,
      allowFinal: session.status === "FINAL",
    });

    if (outcome.status === "SCORED" || outcome.status === "UNCHANGED") {
      reparsed += 1;
    }
    if (outcome.status === "FINAL_PROTECTED") {
      protectedFinal += 1;
    }
    if (session.status === "FINAL") {
      recalculatedFinal += 1;
    }
    for (const driverId of outcome.unknownDrivers ?? []) {
      unknownDrivers.add(driverId);
    }
  }

  return {
    seasonYear: targetYear,
    drivers: calendar.drivers,
    merged: repair.merged,
    renamed: repair.renamed,
    reparsed,
    recalculatedFinal,
    protectedFinal,
    unknownDrivers: [...unknownDrivers],
    standings,
    warnings,
  };
}

export function formatResyncMessage(result: ResyncResult): string {
  const standingsLabel =
    result.standings &&
    !result.standings.skipped &&
    result.standings.round !== null
      ? ` Classements R${result.standings.round} synchronisés.`
      : "";
  const unknownLabel =
    result.unknownDrivers.length > 0
      ? ` Pilotes toujours inconnus : ${result.unknownDrivers.join(", ")}.`
      : "";
  const warningLabel =
    result.warnings.length > 0 ? ` ${result.warnings.join(" ")}` : "";

  return (
    `Pilotes resynchronisés (${result.drivers}), ` +
    `${result.merged + result.renamed} identifiant(s) réparé(s), ` +
    `${result.reparsed} résultat(s) re-parsé(s), ` +
    `${result.recalculatedFinal} séance(s) FINAL recalculée(s)` +
    (result.protectedFinal > 0
      ? `, ${result.protectedFinal} séance(s) restée(s) protégée(s)`
      : "") +
    "." +
    `${standingsLabel}${unknownLabel}${warningLabel}`
  );
}
