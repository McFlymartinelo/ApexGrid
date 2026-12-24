import { and, asc, eq, inArray, lt, max, ne } from "drizzle-orm";

import { getDb } from "../../src/lib/db";
import {
  driverStandings,
  drivers,
  grandsPrix,
  notificationLog,
  seasons,
  sessionResults,
  sessions,
} from "../../src/lib/db/schema";
import { ingestLiveSnapshot } from "../../src/lib/live/service";
import type { ExtraSessionJson } from "../../src/lib/practice-types";
import { upsertBlock } from "../../src/lib/race-intelligence/service";
import {
  simulateWeather,
  toLiveSnapshot,
  type RaceSimulation,
  type Random,
  type SimDriver,
  type TimedDriver,
} from "./race-simulator";

/** Database side shared by `demo:gp` (local) and `demo:weekend` (production). */

export type Entrant = SimDriver & {
  id: string;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
};

export async function requireActiveSeason() {
  const [season] = await getDb()
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) {
    throw new Error("Aucune saison active : lance db:seed puis db:sync.");
  }
  return season;
}

/** Championship order, two cars per team, numbered drivers only. */
export async function loadEntrants(seasonId: string): Promise<Entrant[]> {
  const db = getDb();
  const [latest] = await db
    .select({ round: max(driverStandings.round) })
    .from(driverStandings)
    .where(eq(driverStandings.seasonId, seasonId));

  const rows = await db
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      number: drivers.number,
      code: drivers.code,
      fullName: drivers.fullName,
      teamName: drivers.teamName,
      teamColorHex: drivers.teamColorHex,
      position: driverStandings.position,
    })
    .from(drivers)
    .leftJoin(
      driverStandings,
      and(
        eq(driverStandings.driverId, drivers.id),
        eq(driverStandings.round, latest?.round ?? 0),
      ),
    )
    .where(and(eq(drivers.seasonId, seasonId), eq(drivers.isActive, true)))
    .orderBy(asc(driverStandings.position), asc(drivers.fullName));

  const carsByTeam = new Map<string, number>();
  const entrants: Entrant[] = [];
  for (const { position: _position, number, ...driver } of rows) {
    const cars = carsByTeam.get(driver.teamName) ?? 0;
    if (number === null || cars >= 2) continue;
    carsByTeam.set(driver.teamName, cars + 1);
    entrants.push({ ...driver, number });
  }
  assertEnoughEntrants(entrants);
  return entrants;
}

/** Ten classified cars are needed even after five retirements. */
export function assertEnoughEntrants(entrants: readonly unknown[]): void {
  if (entrants.length < 15) {
    throw new Error(
      `Seulement ${entrants.length} pilotes utilisables. Lance d'abord « npm run db:sync ».`,
    );
  }
}

/** Deletes a demo Grand Prix and everything attached to it. */
export async function deleteDemoGrandPrix(externalId: string): Promise<boolean> {
  const db = getDb();
  const gps = await db
    .select({ id: grandsPrix.id })
    .from(grandsPrix)
    .where(eq(grandsPrix.externalId, externalId));
  if (gps.length === 0) return false;

  // Same seed → same hashes: a leftover row would mute the next push.
  const hashes = await db
    .select({ hash: sessionResults.resultsHash })
    .from(sessionResults)
    .innerJoin(sessions, eq(sessions.id, sessionResults.sessionId))
    .where(
      inArray(
        sessions.grandPrixId,
        gps.map((gp) => gp.id),
      ),
    );
  if (hashes.length > 0) {
    await db.delete(notificationLog).where(
      and(
        eq(notificationLog.kind, "SCORE_CHANGE"),
        inArray(
          notificationLog.ref,
          hashes.map((row) => row.hash),
        ),
      ),
    );
  }
  // Cascades: sessions, odds, grids, scores, live, badges and used jokers
  // (recreated unused by the app on demand).
  await db.delete(grandsPrix).where(eq(grandsPrix.externalId, externalId));
  return true;
}

/** Real races that the Jeux page would show before the demo one. */
export async function unfinishedRealRaces(
  seasonId: string,
  demoExternalId: string,
): Promise<string[]> {
  const rows = await getDb()
    .select({ name: grandsPrix.name })
    .from(sessions)
    .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .where(
      and(
        eq(grandsPrix.seasonId, seasonId),
        eq(sessions.type, "RACE"),
        ne(sessions.status, "FINAL"),
        ne(grandsPrix.externalId, demoExternalId),
        lt(sessions.startsAtUtc, new Date(Date.now() + 48 * 60 * 60_000)),
      ),
    );
  return rows.map((row) => row.name);
}

/**
 * Feeds the race lap by lap to the live service and prints its highlights.
 * Returns the number of refused snapshots.
 */
export async function playLaps(input: {
  sessionId: string;
  race: RaceSimulation;
  entrants: readonly Entrant[];
  lapMs: number;
  fromLap?: number;
}): Promise<number> {
  const { race, lapMs } = input;
  const total = race.laps.length;
  const codes = new Map(
    input.entrants.map((driver) => [driver.number, driver.code]),
  );
  let refused = 0;
  let retired = 0;
  for (const state of race.laps.slice((input.fromLap ?? 1) - 1)) {
    const startedAt = Date.now();
    const result = await ingestLiveSnapshot({
      sessionId: input.sessionId,
      snapshot: toLiveSnapshot(race, state.lap),
    });
    if (!result.ok) refused += 1;

    const out = state.cars.filter((car) => car.retired);
    const events = [
      state.safetyCarOnTrack ? "🟡 SC" : "",
      out.length > retired
        ? `❌ ${out.slice(retired).map((car) => codes.get(car.driver.number)).join(", ")}`
        : "",
    ].join(" ");
    retired = out.length;
    if (state.lap === 1 || state.lap % 5 === 0 || state.lap === total || events.trim()) {
      const top = state.cars
        .slice(0, 5)
        .map((car) => codes.get(car.driver.number))
        .join(" ");
      console.log(
        `   T${String(state.lap).padStart(2)}/${total}  ${top}  ${events}`,
      );
    }
    const rest = lapMs - (Date.now() - startedAt);
    if (rest > 0) await new Promise((resolve) => setTimeout(resolve, rest));
  }
  return refused;
}

/** Fills the race analysis, which real sessions get from OpenF1. */
export async function storeRaceAnalysis(
  sessionId: string,
  race: RaceSimulation,
  random: Random,
): Promise<void> {
  const blocks = [
    ["WEATHER", simulateWeather(random)],
    ["STINTS", race.stints],
    ["PIT", race.pitStops],
    ["LAPS", race.lapRows],
    ["GRID", race.grid],
    ["RACE_CONTROL", race.raceControl],
    ["OVERTAKES", race.overtakes],
  ] as const;
  for (const [block, payload] of blocks) {
    await upsertBlock({ sessionId, block, payload, source: "DERIVED" });
  }
}

/** A timed session shown as read-only information on the weekend page. */
export function practiceJson(
  type: ExtraSessionJson["type"],
  order: readonly TimedDriver[],
  entrants: readonly Entrant[],
  startsAt: Date,
  sessionKey: number,
): ExtraSessionJson {
  const byNumber = new Map(entrants.map((driver) => [driver.number, driver]));
  const best = order[0]!.lapSec;
  return {
    type,
    startsAtUtc: startsAt.toISOString(),
    endsAtUtc: new Date(startsAt.getTime() + 60 * 60_000).toISOString(),
    result: {
      sessionKey,
      fetchedAtUtc: new Date().toISOString(),
      rows: order.map(({ driver, lapSec }, index) => {
        const meta = byNumber.get(driver.number)!;
        return {
          position: index + 1,
          driverNumber: driver.number,
          code: meta.code,
          fullName: meta.fullName,
          teamName: meta.teamName,
          teamColorHex: meta.teamColorHex,
          bestLapSeconds: lapSec,
          gapSeconds: Math.round((lapSec - best) * 1000) / 1000,
          laps: 18 + (driver.number % 8),
          compounds: [
            { compound: "MEDIUM" as const, laps: 12 },
            { compound: "SOFT" as const, laps: 6 },
          ],
        };
      }),
    },
  };
}
