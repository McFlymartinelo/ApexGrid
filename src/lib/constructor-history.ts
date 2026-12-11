import { desc, inArray } from "drizzle-orm";

import { getDb } from "./db";
import { constructorSeasonStats } from "./db/schema";
import { constructorLineage } from "./f1-metadata";
import { fetchJolpica } from "./jolpica/client";
import { normalizeConstructorStandings } from "./jolpica/normalize";
import {
  constructorSeasonsResponseSchema,
  constructorSeasonStandingsResponseSchema,
} from "./jolpica/schemas";

export type ConstructorSeasonHistoryEntry = {
  seasonYear: number;
  /** Jolpica `constructorId` used that season (renames have their own id). */
  constructorId: string;
  teamName: string;
  teamColorHex: string;
  position: number;
  /** Numeric value formatted with two decimals, e.g. "833.00". */
  points: string;
  wins: number;
};

export type ConstructorSeasonHistory = {
  seasons: ConstructorSeasonHistoryEntry[];
  /** True when Jolpica could not be reached for at least one season. */
  partial: boolean;
};

const CONSTRUCTOR_ID_PATTERN = /^[a-z0-9_]+$/i;
const MAX_SEASONS = 100;
/** The Constructors' Championship only exists since 1958. */
const FIRST_CONSTRUCTORS_SEASON = 1958;
/**
 * Starts are spaced 300 ms apart (~3.3 req/s), just under Jolpica's 4/s burst
 * limit. Requests overlap instead of waiting for each response, which turns a
 * first open of ~20 seasons from ~50 s into a few seconds.
 */
const HISTORY_REQUEST_INTERVAL_MS = 300;

const inFlight = new Map<string, Promise<ConstructorSeasonHistory>>();

function toEntry(
  row: typeof constructorSeasonStats.$inferSelect,
): ConstructorSeasonHistoryEntry {
  return {
    seasonYear: row.seasonYear,
    constructorId: row.constructorExternalId,
    teamName: row.teamName,
    teamColorHex: row.teamColorHex,
    position: row.position,
    points: row.points,
    wins: row.wins,
  };
}

async function readCached(
  constructorIds: readonly string[],
): Promise<ConstructorSeasonHistoryEntry[]> {
  if (constructorIds.length === 0) return [];
  const rows = await getDb()
    .select()
    .from(constructorSeasonStats)
    .where(
      inArray(constructorSeasonStats.constructorExternalId, [
        ...constructorIds,
      ]),
    )
    .orderBy(desc(constructorSeasonStats.seasonYear));
  return rows.map(toEntry);
}

/**
 * Complete championship history of a constructor, cached in
 * `constructor_season_stats`.
 *
 * Renamed teams are followed through their lineage (Toro Rosso → AlphaTauri →
 * RB, Renault → Alpine, Force India → Racing Point → Aston Martin, Sauber →
 * BMW/Alfa → Audi). The first open fetches each id's seasons then one
 * standings snapshot per missing season; later opens are a single database
 * read. A failed season never blocks the others.
 */
export function getConstructorSeasonHistory(
  constructorExternalId: string,
): Promise<ConstructorSeasonHistory> {
  if (!CONSTRUCTOR_ID_PATTERN.test(constructorExternalId)) {
    return Promise.reject(new Error("INVALID_CONSTRUCTOR_ID"));
  }

  const existing = inFlight.get(constructorExternalId);
  if (existing) return existing;

  const task = loadConstructorSeasonHistory(constructorExternalId).finally(
    () => {
      inFlight.delete(constructorExternalId);
    },
  );
  inFlight.set(constructorExternalId, task);
  return task;
}

async function loadConstructorSeasonHistory(
  constructorExternalId: string,
): Promise<ConstructorSeasonHistory> {
  const lineage = constructorLineage(constructorExternalId);
  const constructorIds = lineage.map((entry) => entry.constructorId);

  const cached = await readCached(constructorIds);
  const cachedYears = new Set(cached.map((row) => row.seasonYear));

  // season → constructorId, following the lineage year by year.
  const seasonByYear = new Map<number, string>();
  let indexFailures = 0;

  await Promise.all(
    lineage.map(async (entry) => {
      try {
        const data = await fetchJolpica(
          `constructors/${encodeURIComponent(
            entry.constructorId,
          )}/seasons.json`,
          constructorSeasonsResponseSchema,
          { minIntervalMs: HISTORY_REQUEST_INTERVAL_MS },
        );
        for (const season of data.MRData.SeasonTable.Seasons) {
          const year = Number.parseInt(season.season, 10);
          if (
            Number.isInteger(year) &&
            year >= Math.max(entry.fromYear, FIRST_CONSTRUCTORS_SEASON) &&
            year <= new Date().getUTCFullYear() + 1
          ) {
            seasonByYear.set(year, entry.constructorId);
          }
        }
      } catch {
        indexFailures += 1;
      }
    }),
  );

  const missingSeasons = [...seasonByYear.entries()]
    .filter(([seasonYear]) => !cachedYears.has(seasonYear))
    .sort(([left], [right]) => left - right)
    .slice(0, MAX_SEASONS);

  let partial = indexFailures === lineage.length && cached.length === 0;

  const fetched = (
    await Promise.all(
      missingSeasons.map(async ([seasonYear, constructorId]) => {
        try {
          const data = await fetchJolpica(
            `${seasonYear}/constructors/${encodeURIComponent(
              constructorId,
            )}/constructorStandings.json`,
            constructorSeasonStandingsResponseSchema,
            { minIntervalMs: HISTORY_REQUEST_INTERVAL_MS },
          );
          const standing =
            data.MRData.StandingsTable.StandingsLists[0]
              ?.ConstructorStandings[0];
          if (!standing) return null;

          const [row] = normalizeConstructorStandings([standing]);
          if (!row) return null;

          return {
            seasonYear,
            constructorId,
            // Jolpica keeps the name the team had that season (e.g. "RB F1
            // Team" in 2024), which is what a history table should show.
            teamName: standing.Constructor.name,
            teamColorHex: row.teamColorHex,
            position: row.position,
            points: row.points,
            wins: row.wins,
          } satisfies ConstructorSeasonHistoryEntry;
        } catch {
          partial = true;
          return null;
        }
      }),
    )
  ).filter(
    (row): row is ConstructorSeasonHistoryEntry => row !== null,
  );

  if (fetched.length > 0) {
    const db = getDb();
    for (const row of fetched) {
      await db
        .insert(constructorSeasonStats)
        .values({
          constructorExternalId: row.constructorId,
          seasonYear: row.seasonYear,
          teamName: row.teamName,
          teamColorHex: row.teamColorHex,
          position: row.position,
          points: row.points,
          wins: row.wins,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            constructorSeasonStats.constructorExternalId,
            constructorSeasonStats.seasonYear,
          ],
          set: {
            teamName: row.teamName,
            teamColorHex: row.teamColorHex,
            position: row.position,
            points: row.points,
            wins: row.wins,
            updatedAt: new Date(),
          },
        });
    }
  }

  const seasons =
    fetched.length > 0 ? await readCached(constructorIds) : cached;

  // One row per season even if two lineage ids overlap on a transition year.
  const byYear = new Map<number, ConstructorSeasonHistoryEntry>();
  for (const row of seasons) {
    if (!byYear.has(row.seasonYear)) byYear.set(row.seasonYear, row);
  }

  return {
    seasons: [...byYear.values()].sort(
      (a, b) => b.seasonYear - a.seasonYear,
    ),
    partial,
  };
}
