import "dotenv/config";

import { and, asc, eq, max } from "drizzle-orm";

import type { NormalizedResultRow } from "../src/lib/classification";
import { closeDb, getDb } from "../src/lib/db";
import {
  driverOdds,
  driverStandings,
  drivers,
  grandsPrix,
  paddockDuels,
  seasons,
  sessions,
} from "../src/lib/db/schema";
import type { SessionType } from "../src/lib/domain";
import { generateDefaultOdds } from "../src/lib/odds";
import { ensurePaddockDuelForSession } from "../src/lib/paddock-service";
import {
  finalizeSession,
  recalculateSessionScores,
  storeSessionResult,
} from "../src/lib/results/service";
import {
  hashResultPayload,
  type StoredResultPayload,
} from "../src/lib/results/types";
import { computeRevealAtUtc } from "../src/lib/session-status";

/**
 * Production-safe demo weekend. Creates a fake Grand Prix (Qualifying,
 * Sprint, Race) that never collides with the real calendar, publishes the
 * odds, and can then be locked, scored with a plausible result, finalized or
 * removed. The GP external id does not start with `jolpica:` so the results
 * worker never tries to fetch it, and it is not a `seed-%` id so the daily
 * calendar sync leaves it alone.
 *
 * Usage:
 *   npm run demo:weekend            # (re)create and open the weekend
 *   npm run demo:weekend -- --lock  # close the predictions
 *   npm run demo:weekend -- --result # lock + write results + score
 *   npm run demo:weekend -- --final # freeze the scores
 *   npm run demo:weekend -- --cleanup
 *
 * In Docker:
 *   docker compose exec app node dist/weekend-demo.cjs
 *   docker compose exec app node dist/weekend-demo.cjs --lock
 */

const DEMO_EXTERNAL_ID = "demo:weekend";
const DEMO_ROUND = 99;
const DEMO_NAME = "Grand Prix de démonstration";
const DEMO_CIRCUIT = "Circuit de démonstration";
const DEMO_COUNTRY = "France";
const DEMO_TIMEZONE = "Europe/Paris";

type DemoDriver = {
  id: string;
  externalId: string;
  fullName: string;
  teamName: string;
};

type DemoWeekend = {
  id: string;
  seasonId: string;
  name: string;
};

function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

function printLinks(weekend: DemoWeekend): void {
  console.log(`  Week-end : ${appUrl()}/gp?gp=${weekend.id}&session=RACE`);
  console.log(`  Grilles  : ${appUrl()}/grid?gp=${weekend.id}&session=RACE`);
}

async function activeSeason() {
  const db = getDb();
  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) {
    throw new Error(
      "Aucune saison active. Lance d'abord `npm run db:seed` puis `npm run db:sync`.",
    );
  }
  return season;
}

/**
 * Drivers in championship order when standings exist, otherwise by name. The
 * same order drives the demo result so the fastest drivers usually win.
 */
async function loadOrderedDrivers(seasonId: string): Promise<DemoDriver[]> {
  const db = getDb();
  const active = await db
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      fullName: drivers.fullName,
      teamName: drivers.teamName,
    })
    .from(drivers)
    .where(and(eq(drivers.seasonId, seasonId), eq(drivers.isActive, true)))
    .orderBy(asc(drivers.fullName));

  if (active.length === 0) {
    throw new Error(
      "Aucun pilote actif pour la saison. Lance `npm run db:sync` d'abord.",
    );
  }

  const [latest] = await db
    .select({ round: max(driverStandings.round) })
    .from(driverStandings)
    .where(eq(driverStandings.seasonId, seasonId));

  const positions = new Map<string, number>();
  if (typeof latest?.round === "number") {
    const standings = await db
      .select({
        externalId: drivers.externalId,
        position: driverStandings.position,
      })
      .from(driverStandings)
      .innerJoin(drivers, eq(drivers.id, driverStandings.driverId))
      .where(
        and(
          eq(driverStandings.seasonId, seasonId),
          eq(driverStandings.round, latest.round),
        ),
      );
    for (const row of standings) {
      positions.set(row.externalId, row.position);
    }
  }

  return [...active].sort((a, b) => {
    const positionA = positions.get(a.externalId) ?? 999;
    const positionB = positions.get(b.externalId) ?? 999;
    return (
      positionA - positionB || a.fullName.localeCompare(b.fullName, "fr")
    );
  });
}

async function findDemoWeekend(): Promise<DemoWeekend | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: grandsPrix.id,
      seasonId: grandsPrix.seasonId,
      name: grandsPrix.name,
    })
    .from(grandsPrix)
    .where(eq(grandsPrix.externalId, DEMO_EXTERNAL_ID))
    .orderBy(asc(grandsPrix.round))
    .limit(1);
  return row ?? null;
}

async function requireDemoWeekend(): Promise<DemoWeekend> {
  const weekend = await findDemoWeekend();
  if (!weekend) {
    throw new Error(
      "Aucun week-end de démonstration en base. Lance d'abord `npm run demo:weekend`.",
    );
  }
  return weekend;
}

function teammatePair(list: readonly DemoDriver[]) {
  const byTeam = new Map<string, DemoDriver[]>();
  for (const driver of list) {
    const group = byTeam.get(driver.teamName);
    if (group) group.push(driver);
    else byTeam.set(driver.teamName, [driver]);
  }
  for (const [teamName, group] of byTeam) {
    const first = group[0];
    const second = group[1];
    if (first && second) return { first, second, teamName };
  }
  return null;
}

async function createDemoWeekend(): Promise<void> {
  const db = getDb();
  const season = await activeSeason();
  const ordered = await loadOrderedDrivers(season.id);

  if (ordered.length < 3) {
    throw new Error(
      `Seulement ${ordered.length} pilote(s) actif(s) : impossible de créer un podium.`,
    );
  }

  // Re-running the command is the supported reset: cascades remove sessions,
  // predictions, odds, results and scores of the previous demo.
  await db
    .delete(grandsPrix)
    .where(eq(grandsPrix.externalId, DEMO_EXTERNAL_ID));

  const now = new Date();
  const at = (minutes: number) => new Date(now.getTime() + minutes * 60_000);

  // A real weekend shape, far enough away that testers can fill their grids
  // before the automatic lock (~1 day for Qualifying, ~2 days for the Race).
  // The --lock/--result commands advance it on demand, without waiting for
  // the clock.
  const plan: readonly {
    type: SessionType;
    startsAtUtc: Date;
    endsAtUtc: Date;
    lockAtUtc: Date;
  }[] = [
    {
      type: "QUALIFYING",
      startsAtUtc: at(24 * 60),
      endsAtUtc: at(25 * 60),
      lockAtUtc: at(23 * 60),
    },
    {
      type: "SPRINT",
      startsAtUtc: at(26 * 60),
      endsAtUtc: at(27 * 60),
      lockAtUtc: at(25 * 60),
    },
    {
      type: "RACE",
      startsAtUtc: at(48 * 60),
      endsAtUtc: at(50 * 60),
      lockAtUtc: at(47 * 60),
    },
  ];

  const sessionStarts = plan.map((session) => session.startsAtUtc);
  const sessionEnds = plan.map((session) => session.endsAtUtc);

  const [grandPrix] = await db
    .insert(grandsPrix)
    .values({
      seasonId: season.id,
      externalId: DEMO_EXTERNAL_ID,
      round: DEMO_ROUND,
      name: DEMO_NAME,
      circuitName: DEMO_CIRCUIT,
      circuitExternalId: null,
      country: DEMO_COUNTRY,
      timezone: DEMO_TIMEZONE,
      startsAtUtc: sessionStarts[0]!,
      endsAtUtc: sessionEnds[sessionEnds.length - 1]!,
    })
    .returning({ id: grandsPrix.id });
  if (!grandPrix) throw new Error("Création du Grand Prix impossible.");

  const sessionRows = await db
    .insert(sessions)
    .values(
      plan.map((session) => ({
        grandPrixId: grandPrix.id,
        type: session.type,
        startsAtUtc: session.startsAtUtc,
        endsAtUtc: session.endsAtUtc,
        lockAtUtc: session.lockAtUtc,
        revealAtUtc: computeRevealAtUtc(session),
        // LOCKED + no odds is the only state where the Paddock duel can be
        // generated, exactly like the admin flow.
        status: "LOCKED" as const,
      })),
    )
    .returning({ id: sessions.id, type: sessions.type });

  const generated = generateDefaultOdds(
    ordered.map((driver, index) => ({
      driverExternalId: driver.externalId,
      position: index + 1,
    })),
  );
  const oddsByExternal = new Map(
    generated.map((entry) => [entry.driverExternalId, entry]),
  );

  await db.insert(driverOdds).values(
    sessionRows.flatMap((session) =>
      ordered.map((driver) => {
        const odds = oddsByExternal.get(driver.externalId);
        if (!odds) {
          throw new Error(`Cotes manquantes pour ${driver.externalId}.`);
        }
        return {
          sessionId: session.id,
          driverId: driver.id,
          podiumOdd: odds.podiumOdd,
          poleOdd: odds.poleOdd,
          fastestLapOdd: odds.fastestLapOdd,
          dnfOdd: odds.dnfOdd,
        };
      }),
    ),
  );

  const raceSession = sessionRows.find((session) => session.type === "RACE");
  if (raceSession) {
    const duel = await ensurePaddockDuelForSession(raceSession.id);
    if (!duel.created && duel.reason !== "EXISTS") {
      const pair = teammatePair(ordered);
      if (pair) {
        await db
          .insert(paddockDuels)
          .values({
            sessionId: raceSession.id,
            driverAId: pair.first.id,
            driverBId: pair.second.id,
            teamName: pair.teamName,
          })
          .onConflictDoNothing();
      } else {
        console.warn(
          "[demo:weekend] duel Paddock impossible (pas d'équipiers actifs).",
        );
      }
    }
  }

  await db
    .update(sessions)
    .set({ status: "OPEN", oddsPublishedAt: now })
    .where(eq(sessions.grandPrixId, grandPrix.id));

  const weekend = { id: grandPrix.id, seasonId: season.id, name: DEMO_NAME };

  console.log(
    `[demo:weekend] ${DEMO_NAME} créé pour la saison ${season.year} (round ${DEMO_ROUND}).`,
  );
  printLinks(weekend);
  console.log("  Statut : Qualifications, Sprint et Course sont OPEN, cotes publiées.");
  console.log("  Étapes : --lock, puis --result, puis --final ; --cleanup pour supprimer.");
  console.log(
    "  En Docker : docker compose exec app node dist/weekend-demo.cjs --lock",
  );
}

/** Locks every demo session that is still open, and reveals the grids. */
async function lockDemoWeekend(weekend: DemoWeekend): Promise<number> {
  const db = getDb();
  const now = new Date();
  const openRows = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.grandPrixId, weekend.id),
        eq(sessions.status, "OPEN"),
      ),
    );

  for (const session of openRows) {
    const startsAtUtc =
      session.startsAtUtc.getTime() > now.getTime()
        ? session.startsAtUtc
        : new Date(now.getTime() + 60 * 60_000);
    const endsAtUtc =
      session.endsAtUtc.getTime() > startsAtUtc.getTime()
        ? session.endsAtUtc
        : new Date(startsAtUtc.getTime() + 60 * 60_000);

    await db
      .update(sessions)
      .set({
        status: "LOCKED",
        lockAtUtc: now,
        revealAtUtc: now,
        startsAtUtc,
        endsAtUtc,
      })
      .where(eq(sessions.id, session.id));
  }

  return openRows.length;
}

async function lockCommand(): Promise<void> {
  const weekend = await requireDemoWeekend();
  const locked = await lockDemoWeekend(weekend);
  console.log(
    locked > 0
      ? `[demo:weekend] ${locked} séance(s) verrouillée(s), grilles révélées.`
      : "[demo:weekend] aucune séance OPEN à verrouiller.",
  );
  printLinks(weekend);
}

/**
 * A plausible, deterministic result: championship order, a fastest lap for
 * the runner-up, one DNF in the Sprint and two in the Race. The payload is a
 * full classification so P4–P10 and the Paddock questions score correctly.
 */
function buildDemoResult(
  sessionType: SessionType,
  ordered: readonly DemoDriver[],
): StoredResultPayload {
  const dnfCount =
    sessionType === "QUALIFYING" ? 0 : sessionType === "SPRINT" ? 1 : 2;
  const finisherCount = Math.max(3, ordered.length - dnfCount);
  const finishers = ordered.slice(0, finisherCount);
  const dnfDrivers = ordered.slice(finisherCount);
  const first = finishers[0];
  const second = finishers[1];
  if (!first) {
    throw new Error("Pas assez de pilotes pour un résultat de démonstration.");
  }
  // The fastest lap goes to the runner-up when it exists.
  const fastestLap = second ?? first;

  const rows: NormalizedResultRow[] = finishers.map((driver, index) => ({
    driverExternalId: driver.externalId,
    position: index + 1,
    status: "Finished",
    fastestLapRank:
      sessionType === "RACE" && driver.externalId === fastestLap.externalId
        ? 1
        : null,
    lapsCompleted: sessionType === "RACE" ? 57 : null,
  }));

  for (const driver of dnfDrivers) {
    rows.push({
      driverExternalId: driver.externalId,
      position: null,
      status: "Retired",
      fastestLapRank: null,
      lapsCompleted: sessionType === "RACE" ? 12 : null,
    });
  }

  return {
    sessionType,
    rows,
    poleDriverExternalId: first.externalId,
    fastestLapDataAvailable: sessionType === "RACE",
    events:
      sessionType === "RACE"
        ? ({ safetyCarDeployed: true, source: "MANUAL" } as const)
        : null,
  };
}

async function resultCommand(): Promise<void> {
  const db = getDb();
  const weekend = await requireDemoWeekend();
  const locked = await lockDemoWeekend(weekend);
  if (locked > 0) {
    console.log(`[demo:weekend] ${locked} séance(s) verrouillée(s) avant scoring.`);
  }

  const ordered = await loadOrderedDrivers(weekend.seasonId);
  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.grandPrixId, weekend.id))
    .orderBy(asc(sessions.startsAtUtc));

  for (const session of rows) {
    if (session.status === "FINAL") {
      console.warn(
        `[demo:weekend] ${session.type} est déjà FINAL : résultat ignoré.`,
      );
      continue;
    }

    const payload = buildDemoResult(session.type, ordered);
    await storeSessionResult({
      sessionId: session.id,
      payload,
      source: "MANUAL",
      hash: hashResultPayload(payload),
    });

    const outcome = await recalculateSessionScores(session.id);
    if (!outcome.ok) {
      const suffix = outcome.message ? ` (${outcome.message})` : "";
      if (outcome.reason === "INCOMPLETE") {
        console.warn(
          `[demo:weekend] ${session.type} : scores incomplets${suffix}.`,
        );
      } else {
        console.warn(
          `[demo:weekend] ${session.type} : scoring refusé (${outcome.reason})${suffix}.`,
        );
      }
      continue;
    }

    console.log(
      `[demo:weekend] ${session.type} : ${outcome.scored} score(s) PROVISIONAL.`,
    );
  }

  printLinks(weekend);
}

async function finalCommand(): Promise<void> {
  const db = getDb();
  const weekend = await requireDemoWeekend();
  const rows = await db
    .select({ id: sessions.id, type: sessions.type })
    .from(sessions)
    .where(eq(sessions.grandPrixId, weekend.id))
    .orderBy(asc(sessions.startsAtUtc));

  for (const session of rows) {
    await finalizeSession(session.id);
    console.log(`[demo:weekend] ${session.type} : FINAL.`);
  }
  printLinks(weekend);
}

async function cleanupCommand(): Promise<void> {
  const db = getDb();
  const removed = await db
    .delete(grandsPrix)
    .where(eq(grandsPrix.externalId, DEMO_EXTERNAL_ID))
    .returning({ id: grandsPrix.id });
  console.log(
    removed.length > 0
      ? `[demo:weekend] ${removed.length} week-end(s) de démonstration supprimé(s).`
      : "[demo:weekend] aucun week-end de démonstration à supprimer.",
  );
}

function printHelp(): void {
  console.log(`Simulation d'un week-end de GP (données de démonstration).

  npm run demo:weekend              crée (ou recrée) le week-end et ouvre les 3 séances
  npm run demo:weekend -- --lock    verrouille les séances et révèle les grilles
  npm run demo:weekend -- --result  verrouille puis saisit un résultat plausible et score
  npm run demo:weekend -- --final   passe les séances en FINAL
  npm run demo:weekend -- --cleanup supprime le week-end de démonstration

En Docker, remplacer « npm run demo:weekend » par
  docker compose exec app node dist/weekend-demo.cjs`);
}

async function main(): Promise<void> {
  const command = process.argv.slice(2).find((arg) => arg.startsWith("--"));

  switch (command) {
    case undefined:
      await createDemoWeekend();
      break;
    case "--lock":
      await lockCommand();
      break;
    case "--result":
      await resultCommand();
      break;
    case "--final":
      await finalCommand();
      break;
    case "--cleanup":
      await cleanupCommand();
      break;
    case "--help":
      printHelp();
      break;
    default:
      printHelp();
      throw new Error(`Option inconnue : ${command}`);
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      "[demo:weekend] échec :",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
