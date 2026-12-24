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
  users,
} from "../src/lib/db/schema";
import { isQualifyingSession, type SessionType } from "../src/lib/domain";
import { ensureSeasonJokers } from "../src/lib/jokers-service";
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
 * Production-safe mini championship. Creates a dedicated, inactive season
 * with three fictional rounds, real drivers copied from the active season and
 * a full set of odds/jokers. The links below open those rounds directly via
 * `?gp=`, even though the season is not the active one. Nothing uses a
 * `jolpica:` external id, so results sync never touches the demo.
 *
 * Usage:
 *   npm run demo:season                       # (re)create the three rounds
 *   npm run demo:season -- --lock             # lock every open session
 *   npm run demo:season -- --lock --round=2   # lock one round only
 *   npm run demo:season -- --result           # lock + results + scores
 *   npm run demo:season -- --final            # freeze the scores
 *   npm run demo:season -- --cleanup          # remove the whole season
 *
 * In Docker:
 *   docker compose exec app node dist/season-demo.cjs --result --round=2
 */

const DEMO_SEASON_YEAR = 2099;
const DEMO_ROUNDS = [1, 2, 3] as const;
const DEMO_NAMES = [
  "Mini saison — Manche 1",
  "Mini saison — Manche 2",
  "Mini saison — Manche 3",
] as const;
const DEMO_CIRCUIT = "Circuit de démonstration";
const DEMO_COUNTRY = "France";
const DEMO_TIMEZONE = "Europe/Paris";
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

type DemoDriver = {
  id: string;
  externalId: string;
  code: string;
  number: number | null;
  fullName: string;
  nationality: string | null;
  teamName: string;
  teamColorHex: string;
  headshotUrl: string | null;
};

type DemoRound = {
  id: string;
  round: number;
  name: string;
};

function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

function printLinks(rounds: readonly DemoRound[]): void {
  console.log(`  Saison  : ${appUrl()}/calendar?season=${DEMO_SEASON_YEAR}`);
  for (const item of rounds) {
    console.log(
      `  Manche ${item.round} — ${item.name} : ${appUrl()}/gp?gp=${item.id}&session=RACE`,
    );
    console.log(`         Grilles : ${appUrl()}/grid?gp=${item.id}&session=RACE`);
  }
}

async function loadOrderedDrivers(seasonId: string): Promise<DemoDriver[]> {
  const db = getDb();
  const active = await db
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      code: drivers.code,
      number: drivers.number,
      fullName: drivers.fullName,
      nationality: drivers.nationality,
      teamName: drivers.teamName,
      teamColorHex: drivers.teamColorHex,
      headshotUrl: drivers.headshotUrl,
    })
    .from(drivers)
    .where(and(eq(drivers.seasonId, seasonId), eq(drivers.isActive, true)))
    .orderBy(asc(drivers.fullName));

  if (active.length < 3) {
    throw new Error(
      `Seulement ${active.length} pilote(s) actif(s) : il en faut au moins 3.`,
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
    for (const row of standings) positions.set(row.externalId, row.position);
  }

  return [...active].sort((a, b) => {
    const positionA = positions.get(a.externalId) ?? 999;
    const positionB = positions.get(b.externalId) ?? 999;
    return (
      positionA - positionB || a.fullName.localeCompare(b.fullName, "fr")
    );
  });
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

async function createDemoSeason(): Promise<void> {
  const db = getDb();
  const [sourceSeason] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!sourceSeason) {
    throw new Error(
      "Aucune saison active. Lance d'abord `npm run db:seed` puis `npm run db:sync`.",
    );
  }

  const ordered = await loadOrderedDrivers(sourceSeason.id);
  const sourceStandings = await db
    .select()
    .from(driverStandings)
    .where(eq(driverStandings.seasonId, sourceSeason.id));

  // Re-running the command is the supported reset: the cascade removes the
  // rounds, predictions, odds, results and scores of the previous mini season.
  await db.delete(seasons).where(eq(seasons.year, DEMO_SEASON_YEAR));

  const [demoSeason] = await db
    .insert(seasons)
    .values({ year: DEMO_SEASON_YEAR, isActive: false })
    .returning();
  if (!demoSeason) throw new Error("Création de la saison de démonstration impossible.");

  const insertedDrivers = await db
    .insert(drivers)
    .values(
      ordered.map((driver) => ({
        seasonId: demoSeason.id,
        externalId: driver.externalId,
        code: driver.code ?? driver.externalId.slice(0, 3).toUpperCase(),
        number: driver.number,
        fullName: driver.fullName,
        nationality: driver.nationality,
        teamName: driver.teamName,
        teamColorHex: driver.teamColorHex,
        headshotUrl: driver.headshotUrl,
        isActive: true,
      })),
    )
    .returning({
      id: drivers.id,
      externalId: drivers.externalId,
      code: drivers.code,
      number: drivers.number,
      fullName: drivers.fullName,
      nationality: drivers.nationality,
      teamName: drivers.teamName,
      teamColorHex: drivers.teamColorHex,
      headshotUrl: drivers.headshotUrl,
    });

  const driverByExternal = new Map(
    insertedDrivers.map((driver) => [driver.externalId, driver]),
  );
  const demoDrivers = ordered.flatMap((driver) => {
    const copy = driverByExternal.get(driver.externalId);
    return copy ? [{ ...copy, externalId: driver.externalId }] : [];
  });

  const externalById = new Map(ordered.map((driver) => [driver.id, driver.externalId]));
  const copiedStandings = sourceStandings.flatMap((row) => {
    const copy = driverByExternal.get(externalById.get(row.driverId) ?? "");
    if (!copy) return [];
    return [
      {
        seasonId: demoSeason.id,
        round: row.round,
        driverId: copy.id,
        position: row.position,
        points: row.points,
        wins: row.wins,
      },
    ];
  });
  if (copiedStandings.length > 0) {
    await db.insert(driverStandings).values(copiedStandings);
  }

  const allUsers = await db.select({ id: users.id }).from(users);
  for (const user of allUsers) {
    await ensureSeasonJokers(db, user.id, demoSeason.id);
  }

  const generated = generateDefaultOdds(
    demoDrivers.map((driver, index) => ({
      driverExternalId: driver.externalId,
      position: index + 1,
    })),
  );
  const oddsByExternal = new Map(
    generated.map((entry) => [entry.driverExternalId, entry]),
  );

  const now = new Date();
  const rounds: DemoRound[] = [];

  for (let index = 0; index < DEMO_ROUNDS.length; index += 1) {
    const round = DEMO_ROUNDS[index]!;
    // One new round every three days, so friends can play them in order.
    const base = new Date(now.getTime() + (index * 3 + 1) * DAY_MS);
    const plan: readonly {
      type: SessionType;
      startsAtUtc: Date;
      endsAtUtc: Date;
      lockAtUtc: Date;
    }[] = [
      {
        type: "SPRINT_QUALIFYING",
        startsAtUtc: new Date(base.getTime() - 3 * HOUR_MS),
        endsAtUtc: new Date(base.getTime() - 2 * HOUR_MS),
        lockAtUtc: new Date(base.getTime() - 3 * HOUR_MS),
      },
      {
        type: "SPRINT",
        startsAtUtc: base,
        endsAtUtc: new Date(base.getTime() + HOUR_MS),
        lockAtUtc: base,
      },
      {
        type: "QUALIFYING",
        startsAtUtc: new Date(base.getTime() + 2 * HOUR_MS),
        endsAtUtc: new Date(base.getTime() + 3 * HOUR_MS),
        lockAtUtc: new Date(base.getTime() + 2 * HOUR_MS),
      },
      {
        type: "RACE",
        startsAtUtc: new Date(base.getTime() + DAY_MS),
        endsAtUtc: new Date(base.getTime() + DAY_MS + 2 * HOUR_MS),
        lockAtUtc: new Date(base.getTime() + DAY_MS),
      },
    ];

    const [grandPrix] = await db
      .insert(grandsPrix)
      .values({
        seasonId: demoSeason.id,
        externalId: `demo:season-${round}`,
        round,
        name: DEMO_NAMES[index]!,
        circuitName: DEMO_CIRCUIT,
        circuitExternalId: null,
        country: DEMO_COUNTRY,
        timezone: DEMO_TIMEZONE,
        startsAtUtc: plan[0]!.startsAtUtc,
        endsAtUtc: plan[plan.length - 1]!.endsAtUtc,
      })
      .returning({ id: grandsPrix.id });
    if (!grandPrix) throw new Error("Création d'une manche impossible.");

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
          // Opened by the odds publication below, like the admin flow.
          status: "LOCKED" as const,
        })),
      )
      .returning({ id: sessions.id, type: sessions.type });

    await db.insert(driverOdds).values(
      sessionRows.flatMap((session) =>
        demoDrivers.map((driver) => {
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
        const pair = teammatePair(demoDrivers);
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
          console.warn("[demo:season] duel Paddock impossible (pas d'équipiers).");
        }
      }
    }

    await db
      .update(sessions)
      .set({ status: "OPEN", oddsPublishedAt: now })
      .where(eq(sessions.grandPrixId, grandPrix.id));

    rounds.push({ id: grandPrix.id, round, name: DEMO_NAMES[index]! });
  }

  console.log(
    `[demo:season] saison ${DEMO_SEASON_YEAR} créée avec ${rounds.length} manches et ${demoDrivers.length} pilotes.`,
  );
  printLinks(rounds);
  console.log("  Étapes : --lock, puis --result, puis --final ; --cleanup pour tout supprimer.");
  console.log("  En Docker : docker compose exec app node dist/season-demo.cjs --lock");
}

async function demoSeasonId(): Promise<string> {
  const db = getDb();
  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.year, DEMO_SEASON_YEAR))
    .limit(1);
  if (!season) {
    throw new Error(
      "Aucune mini saison en base. Lance d'abord `npm run demo:season`.",
    );
  }
  return season.id;
}

async function selectedRounds(round: number | null): Promise<DemoRound[]> {
  const db = getDb();
  const seasonId = await demoSeasonId();
  const rows = await db
    .select({ id: grandsPrix.id, round: grandsPrix.round, name: grandsPrix.name })
    .from(grandsPrix)
    .where(eq(grandsPrix.seasonId, seasonId))
    .orderBy(asc(grandsPrix.round));
  if (round !== null && !DEMO_ROUNDS.includes(round as (typeof DEMO_ROUNDS)[number])) {
    throw new Error(`Round inconnu : ${round} (attendu 1, 2 ou 3).`);
  }
  const selected = round === null ? rows : rows.filter((row) => row.round === round);
  if (selected.length === 0) {
    throw new Error(`Aucune manche ${round ?? ""} dans la mini saison.`);
  }
  return selected;
}

async function lockRounds(rounds: readonly DemoRound[]): Promise<number> {
  const db = getDb();
  const now = new Date();
  let locked = 0;

  for (const item of rounds) {
    const open = await db
      .select()
      .from(sessions)
      .where(and(eq(sessions.grandPrixId, item.id), eq(sessions.status, "OPEN")));

    for (const session of open) {
      const startsAtUtc =
        session.startsAtUtc.getTime() > now.getTime()
          ? session.startsAtUtc
          : new Date(now.getTime() + HOUR_MS);
      const endsAtUtc =
        session.endsAtUtc.getTime() > startsAtUtc.getTime()
          ? session.endsAtUtc
          : new Date(startsAtUtc.getTime() + HOUR_MS);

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
      locked += 1;
    }
  }

  return locked;
}

async function lockCommand(round: number | null): Promise<void> {
  const rounds = await selectedRounds(round);
  const locked = await lockRounds(rounds);
  console.log(
    locked > 0
      ? `[demo:season] ${locked} séance(s) verrouillée(s), grilles révélées.`
      : "[demo:season] aucune séance OPEN à verrouiller.",
  );
  printLinks(rounds);
}

function buildDemoResult(
  sessionType: SessionType,
  ordered: readonly DemoDriver[],
): StoredResultPayload {
  const dnfCount =
    isQualifyingSession(sessionType) ? 0 : sessionType === "SPRINT" ? 1 : 2;
  const finisherCount = Math.max(3, ordered.length - dnfCount);
  const finishers = ordered.slice(0, finisherCount);
  const dnfDrivers = ordered.slice(finisherCount);
  const first = finishers[0];
  const second = finishers[1];
  if (!first) {
    throw new Error("Pas assez de pilotes pour un résultat de démonstration.");
  }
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

async function resultCommand(round: number | null): Promise<void> {
  const db = getDb();
  const rounds = await selectedRounds(round);
  const locked = await lockRounds(rounds);
  if (locked > 0) {
    console.log(`[demo:season] ${locked} séance(s) verrouillée(s) avant scoring.`);
  }

  const seasonId = await demoSeasonId();
  const ordered = await loadOrderedDrivers(seasonId);

  for (const item of rounds) {
    const rows = await db
      .select()
      .from(sessions)
      .where(eq(sessions.grandPrixId, item.id))
      .orderBy(asc(sessions.startsAtUtc));

    for (const session of rows) {
      if (session.status === "FINAL") {
        console.warn(
          `[demo:season] Manche ${item.round} ${session.type} est déjà FINAL : résultat ignoré.`,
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
        console.warn(
          `[demo:season] Manche ${item.round} ${session.type} : scoring refusé (${outcome.reason})${suffix}.`,
        );
        continue;
      }
      console.log(
        `[demo:season] Manche ${item.round} ${session.type} : ${outcome.scored} score(s) PROVISIONAL.`,
      );
    }
  }

  printLinks(rounds);
}

async function finalCommand(round: number | null): Promise<void> {
  const db = getDb();
  const rounds = await selectedRounds(round);

  for (const item of rounds) {
    const rows = await db
      .select({ id: sessions.id, type: sessions.type })
      .from(sessions)
      .where(eq(sessions.grandPrixId, item.id))
      .orderBy(asc(sessions.startsAtUtc));
    for (const session of rows) {
      await finalizeSession(session.id);
      console.log(
        `[demo:season] Manche ${item.round} ${session.type} : FINAL.`,
      );
    }
  }
  printLinks(rounds);
}

async function cleanupCommand(): Promise<void> {
  const db = getDb();
  const removed = await db
    .delete(seasons)
    .where(eq(seasons.year, DEMO_SEASON_YEAR))
    .returning({ id: seasons.id });
  console.log(
    removed.length > 0
      ? `[demo:season] ${removed.length} saison(s) de démonstration supprimée(s).`
      : "[demo:season] aucune mini saison à supprimer.",
  );
}

function printHelp(): void {
  console.log(`Mini saison de démonstration (3 manches, saison ${DEMO_SEASON_YEAR}).

  npm run demo:season                        crée (ou recrée) les 3 manches
  npm run demo:season -- --lock              verrouille toutes les séances
  npm run demo:season -- --lock --round=2    verrouille une seule manche
  npm run demo:season -- --result            résultats plausibles + scores
  npm run demo:season -- --final             passe les séances en FINAL
  npm run demo:season -- --cleanup           supprime la mini saison

En Docker, remplacer « npm run demo:season » par
  docker compose exec app node dist/season-demo.cjs`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const roundArg = args.find((arg) => /^--round=\d+$/.test(arg));
  const round = roundArg
    ? Number(roundArg.slice("--round=".length))
    : null;
  const command = args.find(
    (arg) => arg.startsWith("--") && arg !== roundArg,
  );

  switch (command) {
    case undefined:
      await createDemoSeason();
      break;
    case "--lock":
      await lockCommand(round);
      break;
    case "--result":
      await resultCommand(round);
      break;
    case "--final":
      await finalCommand(round);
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
      "[demo:season] échec :",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
