import { desc, eq } from "drizzle-orm";

import { getDb } from "./db";
import { driverSeasonStats } from "./db/schema";
import { constructorMeta } from "./f1-metadata";
import { fetchJolpica } from "./jolpica/client";
import { normalizeDriverStandingsRows } from "./jolpica/normalize";
import {
  driverSeasonsResponseSchema,
  driverSeasonStandingsResponseSchema,
} from "./jolpica/schemas";

export type DriverSeasonHistoryEntry = {
  seasonYear: number;
  constructorId: string | null;
  teamName: string;
  teamColorHex: string;
  position: number;
  /** Numeric value formatted with two decimals, e.g. "437.00". */
  points: string;
  wins: number;
};

export type DriverSeasonHistory = {
  seasons: DriverSeasonHistoryEntry[];
  /** True when Jolpica could not be reached for at least one season. */
  partial: boolean;
};

const DRIVER_ID_PATTERN = /^[a-z0-9_]+$/i;
const MAX_SEASONS = 60;
/** 150 ms between history calls keeps a first open around 3 s for a full career. */
const HISTORY_REQUEST_INTERVAL_MS = 150;

/**
 * `constructorMeta` follows the current branding (Toro Rosso → Racing Bulls).
 * Historical rows keep the name the team had that season.
 */
const HISTORICAL_TEAM_NAMES: Record<string, string> = {
  alfa: "Alfa Romeo",
  bmw_sauber: "BMW Sauber",
  brawn: "Brawn",
  caterham: "Caterham",
  force_india: "Force India",
  honda: "Honda",
  lotus_f1: "Lotus F1",
  manor: "Manor",
  marussia: "Marussia",
  racing_point: "Racing Point",
  rb: "RB F1 Team",
  renault: "Renault",
  toro_rosso: "Toro Rosso",
  toyota: "Toyota",
};

const inFlight = new Map<string, Promise<DriverSeasonHistory>>();

function toEntry(row: typeof driverSeasonStats.$inferSelect): DriverSeasonHistoryEntry {
  return {
    seasonYear: row.seasonYear,
    constructorId: row.constructorId,
    teamName: row.teamName,
    teamColorHex: row.teamColorHex,
    position: row.position,
    points: row.points,
    wins: row.wins,
  };
}

async function readCached(
  driverExternalId: string,
): Promise<DriverSeasonHistoryEntry[]> {
  const rows = await getDb()
    .select()
    .from(driverSeasonStats)
    .where(eq(driverSeasonStats.driverExternalId, driverExternalId))
    .orderBy(desc(driverSeasonStats.seasonYear));
  return rows.map(toEntry);
}

/**
 * Complete career table of a driver, cached in `driver_season_stats`.
 *
 * The first open fetches the driver's seasons then one standings snapshot per
 * missing season (Jolpica requires a season in the path). Later opens are a
 * single database read. A failed season never blocks the others.
 */
export function getDriverSeasonHistory(
  driverExternalId: string,
): Promise<DriverSeasonHistory> {
  if (!DRIVER_ID_PATTERN.test(driverExternalId)) {
    return Promise.reject(new Error("INVALID_DRIVER_ID"));
  }

  const existing = inFlight.get(driverExternalId);
  if (existing) return existing;

  const task = loadDriverSeasonHistory(driverExternalId).finally(() => {
    inFlight.delete(driverExternalId);
  });
  inFlight.set(driverExternalId, task);
  return task;
}

async function loadDriverSeasonHistory(
  driverExternalId: string,
): Promise<DriverSeasonHistory> {
  const cached = await readCached(driverExternalId);
  const cachedYears = new Set(cached.map((row) => row.seasonYear));

  let partial = false;
  let seasonYears: number[] = [];

  try {
    const data = await fetchJolpica(
      `drivers/${encodeURIComponent(driverExternalId)}/seasons.json`,
      driverSeasonsResponseSchema,
      { minIntervalMs: 0 },
    );
    seasonYears = data.MRData.SeasonTable.Seasons.map((entry) =>
      Number.parseInt(entry.season, 10),
    )
      .filter((year) => Number.isInteger(year) && year >= 1950)
      .slice(0, MAX_SEASONS);
  } catch {
    // No index available: keep whatever is already cached. The card still
    // renders the current season from the standings.
    partial = cached.length === 0;
  }

  const missingYears = seasonYears.filter((year) => !cachedYears.has(year));
  const fetched: DriverSeasonHistoryEntry[] = [];

  for (const seasonYear of missingYears) {
    try {
      const data = await fetchJolpica(
        `${seasonYear}/drivers/${encodeURIComponent(
          driverExternalId,
        )}/driverStandings.json`,
        driverSeasonStandingsResponseSchema,
        { minIntervalMs: HISTORY_REQUEST_INTERVAL_MS },
      );
      const standing =
        data.MRData.StandingsTable.StandingsLists[0]?.DriverStandings[0];
      if (!standing) continue;

      const [row] = normalizeDriverStandingsRows([standing]);
      if (!row) continue;

      const team = constructorMeta(
        row.constructorId,
        row.constructorName ?? "Indépendant",
      );
      const historicalName = row.constructorId
        ? HISTORICAL_TEAM_NAMES[row.constructorId]
        : undefined;
      fetched.push({
        seasonYear,
        constructorId: row.constructorId ?? null,
        teamName: historicalName ?? team.name,
        teamColorHex: team.color,
        position: row.position,
        points: row.points,
        wins: row.wins,
      });
    } catch {
      partial = true;
    }
  }

  if (fetched.length > 0) {
    const db = getDb();
    for (const row of fetched) {
      await db
        .insert(driverSeasonStats)
        .values({
          driverExternalId,
          seasonYear: row.seasonYear,
          constructorId: row.constructorId,
          teamName: row.teamName,
          teamColorHex: row.teamColorHex,
          position: row.position,
          points: row.points,
          wins: row.wins,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [
            driverSeasonStats.driverExternalId,
            driverSeasonStats.seasonYear,
          ],
          set: {
            constructorId: row.constructorId,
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

  const seasons = fetched.length > 0 ? await readCached(driverExternalId) : cached;
  return { seasons, partial };
}
