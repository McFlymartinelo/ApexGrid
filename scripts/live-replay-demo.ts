import "dotenv/config";

import { and, eq } from "drizzle-orm";

import { closeDb, getDb } from "../src/lib/db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  leagues,
  liveLeagueRanks,
  liveSessionScores,
  predictions,
  seasons,
  sessions,
  users,
} from "../src/lib/db/schema";
import { advanceLiveReplay } from "../src/lib/live/replay-runner";

/**
 * Dev-only C2 fixture: creates a future RACE, a grid for the demo player and
 * plays the Abu Dhabi replay snapshot by snapshot. No live OpenF1 call.
 *
 *   npm run demo:live-replay
 *   npm run demo:live-replay -- --cleanup
 */

const EXTERNAL_ID = "dev:live-replay";
const CLEANUP = process.argv.includes("--cleanup");
const FIXTURE_KEY = "abu-dhabi-2026";

const FIXTURE_DRIVERS = [
  "norris",
  "leclerc",
  "hamilton",
  "russell",
  "piastri",
  "antonelli",
  "gasly",
] as const;

async function cleanup(): Promise<void> {
  const db = getDb();
  await db
    .delete(grandsPrix)
    .where(eq(grandsPrix.externalId, EXTERNAL_ID));
  console.log("[demo:live-replay] fixture removed.");
}

async function main() {
  if (CLEANUP) {
    await cleanup();
    return;
  }

  const db = getDb();
  await db
    .delete(grandsPrix)
    .where(eq(grandsPrix.externalId, EXTERNAL_ID));

  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) throw new Error("No active season. Run npm run db:seed first.");

  const [demoUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, "demo@apexgrid.local"))
    .limit(1);
  if (!demoUser) throw new Error("Demo user missing. Run npm run db:seed.");

  const [demoLeague] = await db
    .select({ id: leagues.id })
    .from(leagues)
    .where(eq(leagues.ownerId, demoUser.id))
    .limit(1);

  const driverRows = await db
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      number: drivers.number,
    })
    .from(drivers)
    .where(
      and(
        eq(drivers.seasonId, season.id),
        eq(drivers.isActive, true),
      ),
    );

  const byExternal = new Map(
    driverRows.map((driver) => [driver.externalId, driver]),
  );
  const fixtureDrivers = FIXTURE_DRIVERS.map((externalId) => {
    const driver = byExternal.get(externalId);
    if (!driver) throw new Error(`Driver ${externalId} missing.`);
    return driver;
  });

  const now = new Date();
  // Simulate a race in progress: reveal is already past, the race is not.
  const startsAtUtc = new Date(now.getTime() - 60 * 1000);
  const endsAtUtc = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const lockAtUtc = new Date(now.getTime() - 2 * 60 * 60 * 1000);
  const revealAtUtc = new Date(startsAtUtc.getTime() - 5 * 60 * 1000);

  const [grandPrix] = await db
    .insert(grandsPrix)
    .values({
      seasonId: season.id,
      externalId: EXTERNAL_ID,
      round: 98,
      name: "Démo live (replay)",
      circuitName: "Yas Marina Circuit",
      circuitExternalId: "yas_marina",
      country: "Émirats arabes unis",
      timezone: "Asia/Dubai",
      startsAtUtc,
      endsAtUtc,
    })
    .returning({ id: grandsPrix.id });
  if (!grandPrix) throw new Error("Demo Grand Prix insert failed.");

  const [session] = await db
    .insert(sessions)
    .values({
      grandPrixId: grandPrix.id,
      type: "RACE",
      startsAtUtc,
      endsAtUtc,
      lockAtUtc,
      revealAtUtc,
      status: "OPEN",
      oddsPublishedAt: now,
      openf1SessionKey: 11436,
    })
    .returning({ id: sessions.id });
  if (!session) throw new Error("Demo session insert failed.");

  await db.insert(driverOdds).values(
    fixtureDrivers.map((driver) => ({
      sessionId: session.id,
      driverId: driver.id,
      podiumOdd: "2.50",
      poleOdd: "2.50",
      fastestLapOdd: "2.50",
      dnfOdd: "5.00",
    })),
  );

  const byNumber = new Map(
    fixtureDrivers.map((driver) => [driver.number, driver]),
  );
  const driverId = (number: number): string => {
    const driver = byNumber.get(number);
    if (!driver) throw new Error(`Fixture driver ${number} missing.`);
    return driver.id;
  };

  await db.insert(predictions).values({
    userId: demoUser.id,
    sessionId: session.id,
    p1DriverId: driverId(1),
    p2DriverId: driverId(16),
    p3DriverId: driverId(44),
    p4DriverId: driverId(63),
    p5DriverId: driverId(81),
    p6DriverId: driverId(12),
    p7DriverId: driverId(10),
    poleDriverId: driverId(1),
    fastestLapDriverId: driverId(1),
    dnfDriverId: driverId(10),
  });

  console.log(
    `[demo:live-replay] session ${session.id} ready, replaying ${FIXTURE_KEY}…`,
  );

  for (let step = 1; step <= 5; step += 1) {
    const result = await advanceLiveReplay(session.id, FIXTURE_KEY);
    if (result.done) {
      console.log(`  step ${step}: replay already finished.`);
      break;
    }
    console.log(
      `  step ${step}: health=${result.ingest.health} complete=${result.ingest.complete} scored=${result.ingest.scored} leagues=${result.ingest.leagues}`,
    );
  }

  const scoreRows = await db
    .select()
    .from(liveSessionScores)
    .where(eq(liveSessionScores.sessionId, session.id));
  const rankRows = await db
    .select()
    .from(liveLeagueRanks)
    .where(eq(liveLeagueRanks.sessionId, session.id));

  console.log("\n[live_session_scores]");
  for (const row of scoreRows) {
    console.log(`  ${row.userId} → ${row.livePoints} pts`);
  }
  console.log("[live_league_ranks]");
  for (const row of rankRows) {
    console.log(
      `  league ${row.leagueId} · user ${row.userId} → rank ${row.rank} (prev ${row.prevRank ?? "—"})`,
    );
  }

  if (demoLeague) {
    console.log(
      `\nOpen: http://localhost:3000/leagues?league=${demoLeague.id}&segment=live`,
    );
  }
  console.log("Cleanup: npm run demo:live-replay -- --cleanup\n");
}

main()
  .catch((error) => {
    console.error(
      "[demo:live-replay] failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
