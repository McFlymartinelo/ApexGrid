import { and, eq, like, sql } from "drizzle-orm";

import { getDb } from "../db";
import {
  drivers,
  grandsPrix,
  seasons,
  sessions,
} from "../db/schema";
import { canonicalDriverId } from "../driver-identity";
import type { ExtraSessionJson } from "../practice-types";
import { mergeExtraSessions } from "../practice-types";
import {
  fetchJolpica,
} from "../jolpica/client";
import type { CalendarGrandPrix } from "../jolpica/normalize";
import {
  normalizeCalendar,
  normalizeDriverStandings,
  normalizeDrivers,
} from "../jolpica/normalize";
import { resolveDriverHeadshots } from "../headshots";
import { fetchDriverHeadshots } from "../openf1/drivers";
import {
  driverStandingsResponseSchema,
  driversResponseSchema,
  racesResponseSchema,
} from "../jolpica/schemas";
import { computeRevealAtUtc } from "../session-status";

export type CalendarSyncResult = {
  skipped?: "EMPTY_CALENDAR";
  seasonYear: number;
  grandsPrix: number;
  sessions: number;
  drivers: number;
  /** Drivers whose headshot was fetched from OpenF1 (2023+). */
  headshots: number;
  warnings: string[];
};

function serializeExtraSessions(
  sessions: CalendarGrandPrix["extraSessions"],
): ExtraSessionJson[] {
  return sessions.map((session) => ({
    type: session.type,
    startsAtUtc: session.startsAtUtc.toISOString(),
    endsAtUtc: session.endsAtUtc.toISOString(),
  }));
}

async function fetchStandings(year: number) {
  const data = await fetchJolpica(
    `${year}/driverStandings.json`,
    driverStandingsResponseSchema,
  );
  const list = data.MRData.StandingsTable.StandingsLists[0];
  return normalizeDriverStandings(list?.DriverStandings ?? []);
}

/**
 * Daily calendar & drivers sync (§6). Upserts by Jolpica ids, never touches
 * odds. New sessions start LOCKED until the admin publishes their odds, which
 * enforces "OPEN only with published odds" (§2.3).
 */
export async function syncCalendar(
  seasonYear = Number(process.env.SEASON_YEAR ?? new Date().getUTCFullYear()),
): Promise<CalendarSyncResult> {
  const racesData = await fetchJolpica(
    `${seasonYear}/races.json`,
    racesResponseSchema,
  );
  const races = racesData.MRData.RaceTable.Races;

  if (races.length === 0) {
    return {
      skipped: "EMPTY_CALENDAR",
      seasonYear,
      grandsPrix: 0,
      sessions: 0,
      drivers: 0,
      headshots: 0,
      warnings: [`No races published for ${seasonYear}; active season left untouched.`],
    };
  }

  const plan = normalizeCalendar(races, seasonYear);
  const warnings = [...plan.warnings];

  const driversData = await fetchJolpica(
    `${seasonYear}/drivers.json`,
    driversResponseSchema,
  );
  const rawDrivers = driversData.MRData.DriverTable.Drivers;

  let standings = await fetchStandings(seasonYear).catch((error: unknown) => {
    warnings.push(
      `Standings unavailable for ${seasonYear}: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
    return [];
  });

  let fallbackStandings: Awaited<ReturnType<typeof fetchStandings>> = [];
  if (standings.length === 0 && seasonYear > 1950) {
    fallbackStandings = await fetchStandings(seasonYear - 1).catch(() => []);
  }

  // Make the id contract explicit: `drivers.external_id` must be the canonical
  // Jolpica `driverId` (e.g. `max_verstappen`, never the ambiguous
  // `verstappen` that Ergast reserves for Jos).
  for (const driver of rawDrivers) {
    const canonical = canonicalDriverId(driver.driverId, driver);
    if (canonical !== driver.driverId) {
      warnings.push(
        `Canonicalized driver id "${driver.driverId}" → "${canonical}" for ${driver.givenName} ${driver.familyName}.`,
      );
    }
  }

  const normalizedDrivers = normalizeDrivers(
    rawDrivers,
    standings,
    fallbackStandings,
  );

  // Headshots are a best-effort enrichment: an OpenF1/F1 media outage must
  // never block the Jolpica calendar/drivers sync.
  let headshots: Awaited<ReturnType<typeof resolveDriverHeadshots>> = new Map();
  try {
    const openF1Headshots = await fetchDriverHeadshots(seasonYear);
    headshots = await resolveDriverHeadshots(
      normalizedDrivers.map((driver) => ({
        code: driver.code,
        fullName: driver.fullName,
        teamName: driver.teamName,
        openF1Url: openF1Headshots.get(driver.code.trim().toUpperCase()) ?? null,
      })),
      { seasonYear },
    );
  } catch (error: unknown) {
    warnings.push(
      `Driver headshots unavailable for ${seasonYear}: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
  }

  const db = getDb();
  let sessionCount = 0;
  let driverCount = 0;
  let headshotCount = 0;

  await db.transaction(async (tx) => {
    await tx
      .update(seasons)
      .set({ isActive: false })
      .where(sql`${seasons.isActive} = true`);

    const [season] = await tx
      .insert(seasons)
      .values({ year: seasonYear, isActive: true })
      .onConflictDoUpdate({
        target: seasons.year,
        set: { isActive: true },
      })
      .returning();
    if (!season) throw new Error("Season upsert failed.");

    // Legacy dev seed used fake rounds 91–93 with `seed-…` external ids.
    // Remove them so a production season only contains the real calendar.
    const removedSeed = await tx
      .delete(grandsPrix)
      .where(
        and(
          eq(grandsPrix.seasonId, season.id),
          like(grandsPrix.externalId, "seed-%"),
        ),
      )
      .returning({ id: grandsPrix.id });
    if (removedSeed.length > 0) {
      warnings.push(
        `Removed ${removedSeed.length} legacy seed Grand Prix from ${seasonYear}.`,
      );
    }

    for (const grandPrix of plan.grandsPrix) {
      const [byExternal] = await tx
        .select({
          id: grandsPrix.id,
          extraSessionsJson: grandsPrix.extraSessionsJson,
        })
        .from(grandsPrix)
        .where(
          and(
            eq(grandsPrix.seasonId, season.id),
            eq(grandsPrix.externalId, grandPrix.externalId),
          ),
        )
        .limit(1);

      let grandPrixId = byExternal?.id;

      if (!grandPrixId) {
        const [byRound] = await tx
          .select({
            id: grandsPrix.id,
            extraSessionsJson: grandsPrix.extraSessionsJson,
          })
          .from(grandsPrix)
          .where(
            and(
              eq(grandsPrix.seasonId, season.id),
              eq(grandsPrix.round, grandPrix.round),
            ),
          )
          .limit(1);

        if (byRound) {
          await tx
            .update(grandsPrix)
            .set({
              externalId: grandPrix.externalId,
              name: grandPrix.name,
              circuitName: grandPrix.circuitName,
              circuitExternalId: grandPrix.circuitExternalId,
              country: grandPrix.country,
              timezone: grandPrix.timezone,
              startsAtUtc: grandPrix.startsAtUtc,
              endsAtUtc: grandPrix.endsAtUtc,
              extraSessionsJson: mergeExtraSessions(
                serializeExtraSessions(grandPrix.extraSessions),
                byRound.extraSessionsJson,
              ),
            })
            .where(eq(grandsPrix.id, byRound.id));
          grandPrixId = byRound.id;
        } else {
          const [inserted] = await tx
            .insert(grandsPrix)
            .values({
              seasonId: season.id,
              externalId: grandPrix.externalId,
              round: grandPrix.round,
              name: grandPrix.name,
              circuitName: grandPrix.circuitName,
              circuitExternalId: grandPrix.circuitExternalId,
              country: grandPrix.country,
              timezone: grandPrix.timezone,
              startsAtUtc: grandPrix.startsAtUtc,
              endsAtUtc: grandPrix.endsAtUtc,
              extraSessionsJson: mergeExtraSessions(
                serializeExtraSessions(grandPrix.extraSessions),
                byExternal?.extraSessionsJson,
              ),
            })
            .returning({ id: grandsPrix.id });
          grandPrixId = inserted?.id;
        }
      } else {
        await tx
          .update(grandsPrix)
          .set({
            round: grandPrix.round,
            name: grandPrix.name,
            circuitName: grandPrix.circuitName,
            circuitExternalId: grandPrix.circuitExternalId,
            country: grandPrix.country,
            timezone: grandPrix.timezone,
            startsAtUtc: grandPrix.startsAtUtc,
            endsAtUtc: grandPrix.endsAtUtc,
            extraSessionsJson: mergeExtraSessions(
              serializeExtraSessions(grandPrix.extraSessions),
              byExternal?.extraSessionsJson,
            ),
          })
          .where(eq(grandsPrix.id, grandPrixId));
      }

      if (!grandPrixId) {
        warnings.push(`Could not upsert ${grandPrix.name}.`);
        continue;
      }

      for (const session of grandPrix.sessions) {
        const [existing] = await tx
          .select({ id: sessions.id })
          .from(sessions)
          .where(
            and(
              eq(sessions.grandPrixId, grandPrixId),
              eq(sessions.type, session.type),
            ),
          )
          .limit(1);

        if (existing) {
          await tx
            .update(sessions)
            .set({
              startsAtUtc: session.startsAtUtc,
              endsAtUtc: session.endsAtUtc,
              lockAtUtc: session.lockAtUtc,
              revealAtUtc: computeRevealAtUtc(session),
            })
            .where(eq(sessions.id, existing.id));
        } else {
          await tx.insert(sessions).values({
            grandPrixId,
            type: session.type,
            startsAtUtc: session.startsAtUtc,
            endsAtUtc: session.endsAtUtc,
            lockAtUtc: session.lockAtUtc,
            revealAtUtc: computeRevealAtUtc(session),
            // No odds yet: the session opens only after publication.
            status: "LOCKED",
          });
          sessionCount += 1;
        }
      }
    }

    if (normalizedDrivers.length > 0) {
      await tx
        .update(drivers)
        .set({ isActive: false })
        .where(eq(drivers.seasonId, season.id));

      for (const driver of normalizedDrivers) {
        const headshotUrl =
          headshots.get(driver.code.trim().toUpperCase()) ?? null;
        if (headshotUrl) headshotCount += 1;
        await tx
          .insert(drivers)
          .values({
            seasonId: season.id,
            ...driver,
            headshotUrl,
          })
          .onConflictDoUpdate({
            target: [drivers.seasonId, drivers.externalId],
            set: {
              code: driver.code,
              number: driver.number,
              fullName: driver.fullName,
              ...(driver.nationality ? { nationality: driver.nationality } : {}),
              teamName: driver.teamName,
              teamColorHex: driver.teamColorHex,
              // Keep the previous photo when OpenF1 has none for this driver.
              ...(headshotUrl ? { headshotUrl } : {}),
              // `normalizeDrivers` deactivates test/reserve drivers that are not
              // in the championship standings; do not force them back active.
              isActive: driver.isActive,
            },
          });
        driverCount += 1;
      }
    } else {
      warnings.push(`No drivers returned for ${seasonYear}; drivers untouched.`);
    }
  });

  return {
    skipped: undefined,
    seasonYear,
    grandsPrix: plan.grandsPrix.length,
    sessions: sessionCount,
    drivers: driverCount,
    headshots: headshotCount,
    warnings,
  };
}
