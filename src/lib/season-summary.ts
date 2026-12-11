import { inArray } from "drizzle-orm";

import { getDb } from "./db";
import { drivers as driversTable } from "./db/schema";
import { canonicalDriverId } from "./driver-identity";
import { constructorMeta } from "./f1-metadata";
import { fetchJolpica } from "./jolpica/client";
import {
  seasonConstructorStandingsResponseSchema,
  seasonDriverStandingsResponseSchema,
} from "./jolpica/schemas";
import {
  getWikipediaPortraits,
  wikiTitleKey,
  wikipediaTitleFromUrl,
} from "./wiki-media";

export type SeasonSummaryDriver = {
  position: number;
  driverExternalId: string;
  code: string;
  fullName: string;
  /** Jolpica nationality demonym, e.g. "Dutch". */
  nationality: string | null;
  teamName: string;
  teamColorHex: string;
  headshotUrl: string | null;
  points: string;
  wins: number;
};

export type SeasonSummaryConstructor = {
  position: number;
  teamName: string;
  teamColorHex: string;
  points: string;
  wins: number;
};

export type SeasonSummary = {
  seasonYear: number;
  /** Last round covered by the final standings; null when unavailable. */
  round: number | null;
  drivers: SeasonSummaryDriver[];
  constructors: SeasonSummaryConstructor[];
};

const MIN_SEASON = 1950;
const MAX_SEASON = 2100;

/**
 * Final (or latest) standings of a season, straight from Jolpica. Used by the
 * read-only season view opened from a constructor history. Jolpica's in-memory
 * client cache keeps repeat opens free.
 */
export async function getSeasonSummary(
  seasonYear: number,
): Promise<SeasonSummary | null> {
  if (
    !Number.isInteger(seasonYear) ||
    seasonYear < MIN_SEASON ||
    seasonYear > MAX_SEASON
  ) {
    throw new Error("INVALID_SEASON");
  }

  const [driverData, constructorData] = await Promise.all([
    fetchJolpica(
      `${seasonYear}/driverStandings.json`,
      seasonDriverStandingsResponseSchema,
    ),
    fetchJolpica(
      `${seasonYear}/constructorStandings.json`,
      seasonConstructorStandingsResponseSchema,
    ),
  ]);

  const driverList = driverData.MRData.StandingsTable.StandingsLists[0];
  const constructorList =
    constructorData.MRData.StandingsTable.StandingsLists[0];

  const drivers: SeasonSummaryDriver[] = [];
  const wikiTitleByDriver = new Map<string, string>();
  for (const entry of driverList?.DriverStandings ?? []) {
    // Entries with `positionText: "-"` (mid-season substitutes) have no rank
    // and are not part of the final championship picture.
    const position = entry.position
      ? Number.parseInt(entry.position, 10)
      : Number.NaN;
    if (!Number.isInteger(position) || position <= 0) continue;

    const constructor = entry.Constructors?.[0];
    const team = constructorMeta(
      constructor?.constructorId,
      constructor?.name ?? "Indépendant",
    );
    const points = Number.parseFloat(entry.points ?? "0");
    const wins = Number.parseInt(entry.wins ?? "0", 10);
    const fullName = `${entry.Driver.givenName} ${entry.Driver.familyName}`;
    const driverExternalId = canonicalDriverId(
      entry.Driver.driverId,
      entry.Driver,
    );

    wikiTitleByDriver.set(
      driverExternalId,
      wikipediaTitleFromUrl(entry.Driver.url) ?? fullName,
    );

    drivers.push({
      position,
      driverExternalId,
      code:
        entry.Driver.code ??
        entry.Driver.familyName.slice(0, 3).toUpperCase(),
      fullName,
      nationality: entry.Driver.nationality ?? null,
      teamName: team.name,
      teamColorHex: team.color,
      headshotUrl: null,
      points:
        Number.isFinite(points) && points >= 0 ? points.toFixed(2) : "0.00",
      wins: Number.isInteger(wins) && wins >= 0 ? wins : 0,
    });
  }

  await attachHeadshots(drivers, wikiTitleByDriver);

  const constructors: SeasonSummaryConstructor[] = [];
  for (const entry of constructorList?.ConstructorStandings ?? []) {
    const position = entry.position
      ? Number.parseInt(entry.position, 10)
      : Number.NaN;
    if (!Number.isInteger(position) || position <= 0) continue;

    const meta = constructorMeta(
      entry.Constructor.constructorId,
      entry.Constructor.name,
    );
    const points = Number.parseFloat(entry.points ?? "0");
    const wins = Number.parseInt(entry.wins ?? "0", 10);

    constructors.push({
      position,
      // Jolpica keeps the name the team had that season (e.g. "RB F1 Team"
      // in 2024): a season sheet should not rewrite history.
      teamName: entry.Constructor.name,
      teamColorHex: meta.color,
      points:
        Number.isFinite(points) && points >= 0 ? points.toFixed(2) : "0.00",
      wins: Number.isInteger(wins) && wins >= 0 ? wins : 0,
    });
  }

  if (drivers.length === 0 && constructors.length === 0) return null;

  const rawRound = driverList?.round ?? constructorList?.round;
  const parsedRound = rawRound ? Number.parseInt(rawRound, 10) : NaN;

  return {
    seasonYear,
    round:
      Number.isInteger(parsedRound) && parsedRound > 0 ? parsedRound : null,
    drivers,
    constructors,
  };
}

/**
 * F1 media portraits exist for the current grid (stored in `drivers`), while
 * retired drivers resolve through Wikipedia. A DB/API miss simply leaves the
 * initials fallback in place.
 */
async function attachHeadshots(
  drivers: SeasonSummaryDriver[],
  wikiTitleByDriver: ReadonlyMap<string, string>,
): Promise<void> {
  if (drivers.length === 0) return;

  const currentHeadshots = new Map<string, string | null>();
  try {
    const rows = await getDb()
      .select({
        externalId: driversTable.externalId,
        headshotUrl: driversTable.headshotUrl,
      })
      .from(driversTable)
      .where(
        inArray(
          driversTable.externalId,
          drivers.map((driver) => driver.driverExternalId),
        ),
      );
    for (const row of rows) {
      currentHeadshots.set(row.externalId, row.headshotUrl);
    }
  } catch {
    // DB unavailable (unit tests, build): use Wikipedia for every driver.
  }

  const missing = drivers.filter(
    (driver) => !currentHeadshots.get(driver.driverExternalId),
  );
  const portraits =
    missing.length > 0
      ? await getWikipediaPortraits(
          missing.map(
            (driver) =>
              wikiTitleByDriver.get(driver.driverExternalId) ??
              driver.fullName,
          ),
        )
      : new Map<string, string>();

  for (const driver of drivers) {
    const current = currentHeadshots.get(driver.driverExternalId);
    if (current) {
      driver.headshotUrl = current;
      continue;
    }
    const title =
      wikiTitleByDriver.get(driver.driverExternalId) ?? driver.fullName;
    driver.headshotUrl = portraits.get(wikiTitleKey(title)) ?? null;
  }
}
