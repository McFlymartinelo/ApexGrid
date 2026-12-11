import { and, eq, lte, max } from "drizzle-orm";

import { getDb } from "../db";
import {
  constructorSeasonStats,
  constructorStandings,
  driverSeasonStats,
  driverStandings,
  drivers,
  grandsPrix,
  seasons,
} from "../db/schema";
import { constructorMeta } from "../f1-metadata";
import { fetchJolpica } from "../jolpica/client";
import {
  normalizeConstructorStandings,
  normalizeDriverStandingsRows,
} from "../jolpica/normalize";
import {
  constructorStandingsResponseSchema,
  driverStandingsResponseSchema,
} from "../jolpica/schemas";

export type StandingsSyncResult = {
  skipped?: "NO_STANDINGS" | "SEASON_NOT_FOUND";
  seasonYear: number;
  round: number | null;
  drivers: number;
  constructors: number;
  warnings: string[];
};

function parseRound(value: string | undefined): number | null {
  if (value === undefined) return null;
  const round = Number.parseInt(value, 10);
  return Number.isInteger(round) && round > 0 ? round : null;
}

/**
 * Daily official standings sync (Jolpica `/driverStandings.json` and
 * `/constructorStandings.json`). A snapshot is stored per round; the latest
 * round is what the Season view displays.
 */
export async function syncStandings(
  seasonYear = Number(process.env.SEASON_YEAR ?? new Date().getUTCFullYear()),
): Promise<StandingsSyncResult> {
  const warnings: string[] = [];
  const db = getDb();

  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.year, seasonYear))
    .limit(1);

  if (!season) {
    return {
      skipped: "SEASON_NOT_FOUND",
      seasonYear,
      round: null,
      drivers: 0,
      constructors: 0,
      warnings: [`Season ${seasonYear} does not exist yet.`],
    };
  }

  const [driverData, constructorData] = await Promise.all([
    fetchJolpica(
      `${seasonYear}/driverStandings.json`,
      driverStandingsResponseSchema,
    ).catch((error: unknown) => {
      warnings.push(
        `Driver standings unavailable for ${seasonYear}: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      );
      return null;
    }),
    fetchJolpica(
      `${seasonYear}/constructorStandings.json`,
      constructorStandingsResponseSchema,
    ).catch((error: unknown) => {
      warnings.push(
        `Constructor standings unavailable for ${seasonYear}: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      );
      return null;
    }),
  ]);

  const driverList = driverData?.MRData.StandingsTable.StandingsLists[0];
  const constructorList =
    constructorData?.MRData.StandingsTable.StandingsLists[0];

  let round =
    parseRound(driverList?.round) ?? parseRound(constructorList?.round);

  if (round === null) {
    const [latestRound] = await db
      .select({ round: max(grandsPrix.round) })
      .from(grandsPrix)
      .where(
        and(
          eq(grandsPrix.seasonId, season.id),
          lte(grandsPrix.endsAtUtc, new Date()),
        ),
      );
    round =
      typeof latestRound?.round === "number" && latestRound.round > 0
        ? latestRound.round
        : null;
  }

  const normalizedDrivers = normalizeDriverStandingsRows(
    driverList?.DriverStandings ?? [],
  );
  const normalizedConstructors = normalizeConstructorStandings(
    constructorList?.ConstructorStandings ?? [],
  );

  if (round === null || (normalizedDrivers.length === 0 && normalizedConstructors.length === 0)) {
    return {
      skipped: "NO_STANDINGS",
      seasonYear,
      round: null,
      drivers: 0,
      constructors: 0,
      warnings: [
        ...warnings,
        `No standings published for ${seasonYear}; existing snapshots untouched.`,
      ],
    };
  }

  const driverRows = await db
    .select({ id: drivers.id, externalId: drivers.externalId })
    .from(drivers)
    .where(eq(drivers.seasonId, season.id));
  const driverIdByExternal = new Map(
    driverRows.map((driver) => [driver.externalId, driver.id]),
  );

  let driverCount = 0;
  let constructorCount = 0;

  await db.transaction(async (tx) => {
    // Replace the snapshot of this round so a correction (penalty, DSQ) never
    // leaves a stale row behind.
    if (normalizedDrivers.length > 0) {
      await tx
        .delete(driverStandings)
        .where(
          and(
            eq(driverStandings.seasonId, season.id),
            eq(driverStandings.round, round),
          ),
        );

      for (const entry of normalizedDrivers) {
        const driverId = driverIdByExternal.get(entry.driverExternalId);
        if (!driverId) {
          warnings.push(
            `Standings driver "${entry.driverExternalId}" (P${entry.position}) is not in drivers.external_id for ${seasonYear}.`,
          );
          continue;
        }
        await tx.insert(driverStandings).values({
          seasonId: season.id,
          round,
          driverId,
          position: entry.position,
          points: entry.points,
          wins: entry.wins,
          updatedAt: new Date(),
        });

        // Mirror the season-to-date line into the career cache used by the
        // driver card, so the current season never needs a Jolpica round-trip.
        const team = constructorMeta(
          entry.constructorId,
          entry.constructorName ?? "Indépendant",
        );
        await tx
          .insert(driverSeasonStats)
          .values({
            driverExternalId: entry.driverExternalId,
            seasonYear,
            constructorId: entry.constructorId ?? null,
            teamName: team.name,
            teamColorHex: team.color,
            position: entry.position,
            points: entry.points,
            wins: entry.wins,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [
              driverSeasonStats.driverExternalId,
              driverSeasonStats.seasonYear,
            ],
            set: {
              constructorId: entry.constructorId ?? null,
              teamName: team.name,
              teamColorHex: team.color,
              position: entry.position,
              points: entry.points,
              wins: entry.wins,
              updatedAt: new Date(),
            },
          });
        driverCount += 1;
      }
    }

    if (normalizedConstructors.length > 0) {
      await tx
        .delete(constructorStandings)
        .where(
          and(
            eq(constructorStandings.seasonId, season.id),
            eq(constructorStandings.round, round),
          ),
        );

      for (const entry of normalizedConstructors) {
        await tx.insert(constructorStandings).values({
          seasonId: season.id,
          round,
          teamName: entry.teamName,
          teamColorHex: entry.teamColorHex,
          position: entry.position,
          points: entry.points,
          wins: entry.wins,
          updatedAt: new Date(),
        });

        // Mirror the season-to-date line into the team history cache, so the
        // constructor card shows the current season without a Jolpica call.
        await tx
          .insert(constructorSeasonStats)
          .values({
            constructorExternalId: entry.constructorId,
            seasonYear,
            teamName: entry.teamName,
            teamColorHex: entry.teamColorHex,
            position: entry.position,
            points: entry.points,
            wins: entry.wins,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: [
              constructorSeasonStats.constructorExternalId,
              constructorSeasonStats.seasonYear,
            ],
            set: {
              teamName: entry.teamName,
              teamColorHex: entry.teamColorHex,
              position: entry.position,
              points: entry.points,
              wins: entry.wins,
              updatedAt: new Date(),
            },
          });
        constructorCount += 1;
      }
    }
  });

  return {
    seasonYear,
    round,
    drivers: driverCount,
    constructors: constructorCount,
    warnings,
  };
}
