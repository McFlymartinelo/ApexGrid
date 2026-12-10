import "dotenv/config";

import { and, eq } from "drizzle-orm";

import { closeDb, getDb } from "../src/lib/db";
import {
  drivers,
  grandsPrix,
  paddockDuels,
  seasons,
  sessions,
} from "../src/lib/db/schema";

/**
 * Dev-only fixture to click the A4 Paddock UI without waiting for a real GP.
 * It creates one future OPEN race named "Démo Paddock (dev)" and its duel.
 *
 *   npm run demo:paddock-ui
 *   npm run demo:paddock-ui -- --cleanup
 *
 * The fixture is deleted and recreated idempotently. It never touches a real
 * Grand Prix, result or score.
 */

const EXTERNAL_ID = "dev:paddock-ui";
const CLEANUP = process.argv.includes("--cleanup");

async function main() {
  const db = getDb();

  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) throw new Error("No active season. Run npm run db:seed first.");

  await db
    .delete(grandsPrix)
    .where(
      and(
        eq(grandsPrix.seasonId, season.id),
        eq(grandsPrix.externalId, EXTERNAL_ID),
      ),
    );

  if (CLEANUP) {
    console.log("[demo:paddock-ui] fixture removed.");
    return;
  }

  const activeDrivers = await db
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      teamName: drivers.teamName,
    })
    .from(drivers)
    .where(
      and(
        eq(drivers.seasonId, season.id),
        eq(drivers.isActive, true),
      ),
    );

  const teams = new Map<string, typeof activeDrivers>();
  for (const driver of activeDrivers) {
    const group = teams.get(driver.teamName) ?? [];
    group.push(driver);
    teams.set(driver.teamName, group);
  }
  const team =
    teams.get("Ferrari") ?? [...teams.values()].find((group) => group.length >= 2);
  if (!team || team.length < 2) {
    throw new Error("No team with two active drivers for the demo.");
  }
  const [driverA, driverB] = team;

  const now = new Date();
  const startsAtUtc = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const endsAtUtc = new Date(now.getTime() + 4 * 60 * 60 * 1000);
  const lockAtUtc = new Date(now.getTime() + 60 * 60 * 1000);
  const revealAtUtc = new Date(startsAtUtc.getTime() - 5 * 60 * 1000);

  const [grandPrix] = await db
    .insert(grandsPrix)
    .values({
      seasonId: season.id,
      externalId: EXTERNAL_ID,
      round: 99,
      name: "Démo Paddock (dev)",
      circuitName: "Autodromo Nazionale di Monza",
      circuitExternalId: "monza",
      country: "France",
      timezone: "Europe/Paris",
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
    })
    .returning({ id: sessions.id });
  if (!session) throw new Error("Demo session insert failed.");

  await db.insert(paddockDuels).values({
    sessionId: session.id,
    driverAId: driverA!.id,
    driverBId: driverB!.id,
    teamName: driverA!.teamName,
  });

  console.log(
    `\n[demo:paddock-ui] ready: ${driverA!.externalId} vs ${driverB!.externalId} (${driverA!.teamName})`,
  );
  console.log(
    `Open: http://localhost:3000/grid?gp=${grandPrix.id}&session=RACE`,
  );
  console.log(
    "Cleanup: npm run demo:paddock-ui -- --cleanup\n",
  );
}

main()
  .catch((error) => {
    console.error(
      "[demo:paddock-ui] failed:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
