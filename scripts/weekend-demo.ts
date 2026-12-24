import "dotenv/config";

import { asc, eq } from "drizzle-orm";

import { closeDb, getDb } from "../src/lib/db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  liveState,
  paddockDuels,
  sessions,
} from "../src/lib/db/schema";
import { SESSION_LABELS, type SessionType } from "../src/lib/domain";
import {
  closeAdvisoryLockClient,
  withAdvisoryLock,
} from "../src/lib/jobs/advisory-lock";
import { parseLiveStatePayload } from "../src/lib/live/types";
import { generateDefaultOdds, parseOddToCents } from "../src/lib/odds";
import { ensurePaddockDuelForSession } from "../src/lib/paddock-service";
import {
  finalizeSession,
  getLatestStoredResult,
  recalculateSessionScores,
  storeSessionResult,
} from "../src/lib/results/service";
import {
  hashResultPayload,
  type StoredResultPayload,
} from "../src/lib/results/types";
import { computeRevealAtUtc } from "../src/lib/session-status";
import {
  assertEnoughEntrants,
  deleteDemoGrandPrix,
  loadEntrants,
  playLaps,
  practiceJson,
  requireActiveSeason,
  storeRaceAnalysis,
  unfinishedRealRaces,
  type Entrant,
} from "./lib/demo-db";
import {
  createRandom,
  simulateWeekend,
  type WeekendSimulation,
} from "./lib/race-simulator";

/**
 * Production-safe demo weekend, to play a whole Grand Prix with friends. It
 * creates a fake Grand Prix that never collides with the real calendar, then
 * each command plays one session: Sprint Qualifying, Sprint, Qualifying, race,
 * then penalty and final. As in the real calendar, a session locks at its own
 * start and never closes the following ones.
 *
 * The GP external id does not start with `jolpica:` so the results worker
 * never tries to fetch it, and it is not a `seed-%` id so the daily calendar
 * sync leaves it alone.
 *
 * Every command is a separate process. The results are drawn from the Grand
 * Prix id and the published odds, so each command rebuilds the same weekend
 * without storing the results anywhere before they are public.
 *
 * See `--help` for the commands. In Docker:
 *   docker compose exec app node dist/weekend-demo.cjs --qualifying
 */

const DEMO_EXTERNAL_ID = "demo:weekend";
const DEMO_ROUND = 99;
const DEMO_NAME = "Grand Prix de démonstration";
const DEMO_CIRCUIT = "Circuit de démonstration";
const DEMO_COUNTRY = "France";
const DEMO_TIMEZONE = "Europe/Paris";
/** Any value enables the live status; far above real OpenF1 keys. */
const LIVE_KEYS = { SPRINT: 990_000_011, RACE: 990_000_012 } as const;
/** Default length of each session, in minutes. */
const SESSION_MINUTES = {
  SPRINT_QUALIFYING: 2,
  QUALIFYING: 2,
  SPRINT: 5,
  RACE: 10,
} as const;
/** Playing order, with the command of each session. */
const STEPS = [
  { type: "SPRINT_QUALIFYING", command: "--sprint-qualifying" },
  { type: "SPRINT", command: "--sprint" },
  { type: "QUALIFYING", command: "--qualifying" },
  { type: "RACE", command: "--race" },
] as const;
/** PostgreSQL advisory lock: two commands never play the weekend at once. */
const DEMO_LOCK = 1099;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

const COMMANDS = [
  "--sprint-qualifying",
  "--qualifying",
  "--sprint",
  "--race",
  "--penalty",
  "--final",
  "--lock",
  "--result",
  "--cleanup",
  "--help",
] as const;
type Command = (typeof COMMANDS)[number];

type SessionRow = typeof sessions.$inferSelect;
type DemoWeekend = {
  id: string;
  seasonId: string;
  sessions: Record<SessionType, SessionRow>;
};

function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

function log(message: string): void {
  console.log(`[demo:weekend] ${message}`);
}

function printLinks(gpId: string, type: SessionType = "RACE"): void {
  console.log(`  Week-end : ${appUrl()}/gp?gp=${gpId}&session=${type}`);
  console.log(`  Grilles  : ${appUrl()}/grid?gp=${gpId}&session=${type}`);
}

/* -------------------------------------------------------------------------- */
/* Loading                                                                    */
/* -------------------------------------------------------------------------- */

async function requireDemoWeekend(): Promise<DemoWeekend> {
  const db = getDb();
  const [gp] = await db
    .select({ id: grandsPrix.id, seasonId: grandsPrix.seasonId })
    .from(grandsPrix)
    .where(eq(grandsPrix.externalId, DEMO_EXTERNAL_ID))
    .limit(1);
  if (!gp) {
    throw new Error(
      "Aucun week-end de démonstration en base. Lance d'abord la commande sans option.",
    );
  }
  const rows = await db
    .select()
    .from(sessions)
    .where(eq(sessions.grandPrixId, gp.id));
  if (rows.length < STEPS.length) {
    throw new Error(
      "Week-end de démonstration créé par une ancienne version : relance la commande sans option.",
    );
  }
  return {
    ...gp,
    sessions: Object.fromEntries(
      rows.map((row) => [row.type, row]),
    ) as DemoWeekend["sessions"],
  };
}

/**
 * The entry list is read back from the published odds, not from the standings:
 * a daily sync between two commands must not change the weekend.
 */
async function loadSimulation(
  weekend: DemoWeekend,
): Promise<WeekendSimulation<Entrant>> {
  const rows = await getDb()
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      number: drivers.number,
      code: drivers.code,
      fullName: drivers.fullName,
      teamName: drivers.teamName,
      teamColorHex: drivers.teamColorHex,
      podiumOdd: driverOdds.podiumOdd,
    })
    .from(driverOdds)
    .innerJoin(drivers, eq(drivers.id, driverOdds.driverId))
    .where(eq(driverOdds.sessionId, weekend.sessions.RACE.id));

  const entrants = rows
    .flatMap(({ number, podiumOdd, ...driver }) =>
      number === null
        ? []
        : [{ ...driver, number, odd: parseOddToCents(podiumOdd) }],
    )
    .sort((a, b) => a.odd - b.odd || a.number - b.number)
    .map(({ odd: _odd, ...driver }): Entrant => driver);
  assertEnoughEntrants(entrants);
  return simulateWeekend(entrants, weekend.id);
}

async function hasResult(session: SessionRow): Promise<boolean> {
  return (await getLatestStoredResult(session.id)) !== null;
}

/** Commands follow the weekend: each one needs the previous results. */
async function assertPlayable(
  weekend: DemoWeekend,
  type: SessionType,
): Promise<void> {
  if (await hasResult(weekend.sessions[type])) {
    throw new Error(`${SESSION_LABELS[type]} : séance déjà jouée.`);
  }
  for (const step of STEPS) {
    if (step.type === type) return;
    if (!(await hasResult(weekend.sessions[step.type]))) {
      throw new Error(
        `Joue d'abord ${SESSION_LABELS[step.type]} avec ${step.command}.`,
      );
    }
  }
}

async function nextStep(weekend: DemoWeekend) {
  for (const step of STEPS) {
    if (!(await hasResult(weekend.sessions[step.type]))) return step;
  }
  return null;
}

/* -------------------------------------------------------------------------- */
/* Creation                                                                   */
/* -------------------------------------------------------------------------- */

function teammatePair(list: readonly Entrant[]) {
  for (const first of list) {
    const second = list.find(
      (driver) =>
        driver.id !== first.id && driver.teamName === first.teamName,
    );
    if (second) return { first, second, teamName: first.teamName };
  }
  return null;
}

async function createDemoWeekend(): Promise<void> {
  const db = getDb();
  const season = await requireActiveSeason();
  const entrants = await loadEntrants(season.id);

  // Re-running the command is the supported reset.
  await deleteDemoGrandPrix(DEMO_EXTERNAL_ID);

  const now = new Date();
  const at = (hours: number) => new Date(now.getTime() + hours * HOUR);

  // Each session locks at its own start. The commands move the clock forward
  // on demand.
  const plan = [
    { type: "SPRINT_QUALIFYING", start: 20, end: 21 },
    { type: "SPRINT", start: 24, end: 25 },
    { type: "QUALIFYING", start: 28, end: 29 },
    { type: "RACE", start: 48, end: 50 },
  ] as const;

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
      startsAtUtc: at(20),
      endsAtUtc: at(50),
    })
    .returning({ id: grandsPrix.id });
  if (!grandPrix) throw new Error("Création du Grand Prix impossible.");

  const sessionRows = await db
    .insert(sessions)
    .values(
      plan.map((item) => {
        const timing = {
          type: item.type,
          startsAtUtc: at(item.start),
          endsAtUtc: at(item.end),
          lockAtUtc: at(item.start),
        };
        return {
          ...timing,
          grandPrixId: grandPrix.id,
          revealAtUtc: computeRevealAtUtc(timing),
          // LOCKED + no odds is the only state where the Paddock duel can be
          // generated, exactly like the admin flow.
          status: "LOCKED" as const,
        };
      }),
    )
    .returning({ id: sessions.id, type: sessions.type });

  const odds = generateDefaultOdds(
    entrants.map((driver, index) => ({
      driverExternalId: driver.externalId,
      position: index + 1,
    })),
  );
  const idByExternal = new Map(
    entrants.map((driver) => [driver.externalId, driver.id]),
  );
  await db.insert(driverOdds).values(
    sessionRows.flatMap((session) =>
      odds.map(({ driverExternalId, ...values }) => ({
        ...values,
        sessionId: session.id,
        driverId: idByExternal.get(driverExternalId)!,
      })),
    ),
  );

  const raceId = sessionRows.find((session) => session.type === "RACE")!.id;
  const duel = await ensurePaddockDuelForSession(raceId);
  if (!duel.created && duel.reason !== "EXISTS") {
    const pair = teammatePair(entrants);
    if (pair) {
      await db
        .insert(paddockDuels)
        .values({
          sessionId: raceId,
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

  await db
    .update(sessions)
    .set({ status: "OPEN", oddsPublishedAt: now })
    .where(eq(sessions.grandPrixId, grandPrix.id));

  log(`${DEMO_NAME} créé pour la saison ${season.year} (round ${DEMO_ROUND}).`);
  printLinks(grandPrix.id, "SPRINT_QUALIFYING");
  console.log("  Les 4 grilles sont OPEN, cotes publiées.");
  console.log(
    "  Verrouillage au départ de chaque séance : Qualifications sprint dans 20 h, Sprint dans 24 h, Qualifications dans 28 h, Course dans 48 h.",
  );
  console.log(
    "  Étapes : --sprint-qualifying, --sprint, --qualifying, --race, --penalty, --final ; --cleanup pour supprimer.",
  );
  const older = await unfinishedRealRaces(season.id, DEMO_EXTERNAL_ID);
  if (older.length > 0) {
    console.log(
      `  ⚠ Course(s) réelle(s) pas encore FINAL : ${older.join(", ")}.\n` +
        "    La page Jeux affichera leurs défis, pas ceux de la démo.",
    );
  }
  const [upcoming] = await db
    .select({ name: grandsPrix.name, endsAtUtc: grandsPrix.endsAtUtc })
    .from(grandsPrix)
    .where(eq(grandsPrix.seasonId, season.id))
    .orderBy(asc(grandsPrix.round))
    .then((rows) => rows.filter((row) => row.endsAtUtc >= now));
  if (upcoming && upcoming.name !== DEMO_NAME) {
    console.log(
      `  ⚠ La page Ligues suit ${upcoming.name} : le direct de la démo n'y sera pas visible.`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Playing one session at a time                                              */
/* -------------------------------------------------------------------------- */

async function publish(
  session: SessionRow,
  payload: StoredResultPayload,
): Promise<void> {
  const label = SESSION_LABELS[session.type];
  await storeSessionResult({
    sessionId: session.id,
    payload,
    source: "MANUAL",
  });
  const outcome = await recalculateSessionScores(session.id);
  if (!outcome.ok) {
    throw new Error(
      `${label} : scores refusés (${outcome.reason}) ${outcome.message ?? ""}`,
    );
  }
  log(
    `${label} : ${outcome.scored} score(s) PROVISIONAL, ${outcome.adjustments} correction(s), ${outcome.notified} notification(s).`,
  );
}

async function storeAnalysis(
  weekend: DemoWeekend,
  simulation: WeekendSimulation<Entrant>,
  type: "SPRINT" | "RACE",
): Promise<void> {
  await storeRaceAnalysis(
    weekend.sessions[type].id,
    type === "RACE" ? simulation.race : simulation.sprint,
    createRandom(type === "RACE" ? 1 : 2),
  );
}

/**
 * Gives the start: the session locks and its grids are revealed. The other
 * sessions are left untouched, so their predictions stay open.
 */
async function startSession(
  weekend: DemoWeekend,
  type: SessionType,
): Promise<void> {
  const db = getDb();
  const session = weekend.sessions[type];
  const now = new Date();
  await db
    .update(sessions)
    .set({
      status: "LOCKED",
      lockAtUtc: earliest(session.lockAtUtc, now),
      revealAtUtc: now,
      startsAtUtc: now,
      endsAtUtc: new Date(now.getTime() + HOUR),
    })
    .where(eq(sessions.id, session.id));
}

/** Lap times shown under the Sprint Qualifying result. */
async function publishSprintQualifying(
  weekend: DemoWeekend,
  simulation: WeekendSimulation<Entrant>,
  startsAtUtc: Date,
): Promise<void> {
  await getDb()
    .update(grandsPrix)
    .set({
      extraSessionsJson: [
        practiceJson(
          "SPRINT_QUALIFYING",
          simulation.sprintQualifying,
          simulation.entrants,
          startsAtUtc,
          LIVE_KEYS.SPRINT,
        ),
      ],
    })
    .where(eq(grandsPrix.id, weekend.id));
}

async function printNextStep(weekend: DemoWeekend): Promise<void> {
  const next = await nextStep(weekend);
  console.log(
    next
      ? `  Ensuite  : ${SESSION_LABELS[next.type]}, avec ${next.command}.`
      : "  Ensuite  : --penalty (facultatif), puis --final.",
  );
}

function earliest(a: Date, b: Date): Date {
  return a < b ? a : b;
}

/**
 * Plays the Sprint or the race live, then publishes its provisional result.
 * An interrupted command can be run again: it resumes on the next lap.
 */
async function liveCommand(
  type: "SPRINT" | "RACE",
  minutes: number,
): Promise<void> {
  const db = getDb();
  const weekend = await requireDemoWeekend();
  await assertPlayable(weekend, type);
  const simulation = await loadSimulation(weekend);
  const race = type === "RACE" ? simulation.race : simulation.sprint;
  const session = weekend.sessions[type];
  const now = new Date();

  const [saved] = await db
    .select({ payload: liveState.payloadJson })
    .from(liveState)
    .where(eq(liveState.sessionId, session.id));
  const lapsDone = Math.max(
    0,
    ...(parseLiveStatePayload(saved?.payload)?.drivers ?? []).map(
      (driver) => driver.lapsCompleted ?? 0,
    ),
  );

  const startsAtUtc = lapsDone > 0 ? session.startsAtUtc : now;
  await db
    .update(sessions)
    .set({
      status: "LIVE",
      openf1SessionKey: LIVE_KEYS[type],
      lockAtUtc: earliest(session.lockAtUtc, startsAtUtc),
      revealAtUtc: startsAtUtc,
      startsAtUtc,
      endsAtUtc: new Date(now.getTime() + minutes * MINUTE + HOUR),
    })
    .where(eq(sessions.id, session.id));

  log(
    lapsDone > 0
      ? `${SESSION_LABELS[type]} : reprise après le tour ${lapsDone}/${race.laps.length}.`
      : `${SESSION_LABELS[type]} : départ, ${race.laps.length} tours en ${minutes} min environ.`,
  );
  console.log(
    `  Direct   : ${appUrl()}/leagues?session=${type}&segment=live`,
  );
  console.log("  Si la commande est coupée, relance-la : la course reprend.");

  const refused = await playLaps({
    sessionId: session.id,
    race,
    entrants: simulation.entrants,
    lapMs: (minutes * MINUTE) / race.laps.length,
    fromLap: lapsDone + 1,
  });
  if (refused > 0) {
    console.warn(`[demo:weekend] ${refused} tour(s) refusé(s) par le direct.`);
  }

  await storeAnalysis(weekend, simulation, type);
  await publish(session, simulation.payloads[type]);
  printLinks(weekend.id, type);
  await printNextStep(weekend);
}

/** Locks a qualifying, lets it run, then publishes its provisional result. */
async function qualifyingCommand(
  type: "SPRINT_QUALIFYING" | "QUALIFYING",
  minutes: number,
): Promise<void> {
  const weekend = await requireDemoWeekend();
  await assertPlayable(weekend, type);
  const simulation = await loadSimulation(weekend);

  await startSession(weekend, type);
  log(
    `${SESSION_LABELS[type]} : départ, grilles verrouillées, résultat dans ${minutes} min.`,
  );
  console.log("  Si la commande est coupée, relance-la.");
  await new Promise((resolve) => setTimeout(resolve, minutes * MINUTE));

  await publishStep(weekend, simulation, type);
  printLinks(weekend.id, type);
  await printNextStep(weekend);
}

/** Post-race decision: the winner drops behind the runner-up. */
async function penaltyCommand(): Promise<void> {
  const weekend = await requireDemoWeekend();
  const race = weekend.sessions.RACE;
  const latest = await getLatestStoredResult(race.id);
  if (!latest) throw new Error("Joue d'abord la course avec --race.");
  if (race.status === "FINAL") {
    throw new Error("La course est FINAL : la pénalité vient avant --final.");
  }
  const { payloads, entrants } = await loadSimulation(weekend);
  if (latest.resultsHash === hashResultPayload(payloads.RACE_FINAL)) {
    throw new Error("Pénalité déjà appliquée.");
  }
  if (latest.resultsHash !== hashResultPayload(payloads.RACE)) {
    throw new Error(
      "Le résultat de la course a été corrigé à la main : pénalité non appliquée.",
    );
  }

  await publish(race, payloads.RACE_FINAL);
  const nameAt = (position: number) => {
    const id = payloads.RACE_FINAL.rows.find(
      (row) => row.position === position,
    )?.driverExternalId;
    return entrants.find((driver) => driver.externalId === id)?.fullName;
  };
  log(`${nameAt(2)} pénalisé, victoire pour ${nameAt(1)}.`);
  printLinks(weekend.id);
}

async function finalCommand(): Promise<void> {
  const weekend = await requireDemoWeekend();
  const types = STEPS.map((step) => step.type);
  for (const type of types) {
    if (!(await hasResult(weekend.sessions[type]))) {
      throw new Error(
        `${SESSION_LABELS[type]} : pas encore de résultat, rien n'est figé.`,
      );
    }
  }
  for (const type of types) {
    await finalizeSession(weekend.sessions[type].id);
    log(`${SESSION_LABELS[type]} : FINAL.`);
  }
  printLinks(weekend.id);
}

/* -------------------------------------------------------------------------- */
/* Shortcuts, one session at a time, without the live                         */
/* -------------------------------------------------------------------------- */

async function requireNextStep(weekend: DemoWeekend) {
  const next = await nextStep(weekend);
  if (!next) {
    throw new Error("Les 4 séances sont déjà jouées : termine avec --final.");
  }
  return next;
}

async function publishStep(
  weekend: DemoWeekend,
  simulation: WeekendSimulation<Entrant>,
  type: SessionType,
): Promise<void> {
  if (type === "SPRINT" || type === "RACE") {
    await storeAnalysis(weekend, simulation, type);
  }
  if (type === "SPRINT_QUALIFYING") {
    await publishSprintQualifying(weekend, simulation, new Date());
  }
  await publish(weekend.sessions[type], simulation.payloads[type]);
}

/** Locks the next session only. */
async function lockCommand(): Promise<void> {
  const weekend = await requireDemoWeekend();
  const { type } = await requireNextStep(weekend);
  const session = weekend.sessions[type];
  if (session.status !== "OPEN") {
    throw new Error(
      `${SESSION_LABELS[type]} : déjà verrouillée, publie son résultat avec --result.`,
    );
  }
  await startSession(weekend, type);
  log(`${SESSION_LABELS[type]} : verrouillée, grilles révélées.`);
  printLinks(weekend.id, type);
  console.log("  Ensuite  : --result pour publier son résultat.");
}

/** Publishes the result of the next session only, locking it if needed. */
async function resultCommand(): Promise<void> {
  const weekend = await requireDemoWeekend();
  const { type } = await requireNextStep(weekend);
  const simulation = await loadSimulation(weekend);
  await startSession(weekend, type);
  await publishStep(weekend, simulation, type);
  printLinks(weekend.id, type);
  await printNextStep(weekend);
}

/* -------------------------------------------------------------------------- */

function printHelp(): void {
  console.log(`Week-end de GP fictif, à jouer à plusieurs.

  (sans option)   crée le week-end, ou le recrée en effaçant les grilles
  --sprint-qualifying  verrouille les Qualifications sprint, puis résultat
  --sprint        verrouille le Sprint, le joue en direct, puis résultat
  --qualifying    verrouille les Qualifications, puis publie leur résultat
  --race          verrouille la Course, la joue en direct, puis résultat
  --penalty       pénalise le vainqueur et recalcule les scores
  --final         fige les 4 séances en FINAL
  --cleanup       supprime le week-end et ses points

Chaque séance se verrouille à son départ ; les suivantes restent ouvertes.

  --minutes=N     durée de la séance (les deux Qualifications ${SESSION_MINUTES.QUALIFYING}, Sprint ${SESSION_MINUTES.SPRINT}, Course ${SESSION_MINUTES.RACE} par défaut)

Raccourcis, sans direct, pour la prochaine séance seulement :
  --lock          la verrouille et révèle ses grilles
  --result        publie son résultat

En local : npm run demo:weekend -- --sprint-qualifying
En Docker : docker compose exec app node dist/weekend-demo.cjs --sprint-qualifying`);
}

function parseArguments(args: readonly string[]): {
  command: Command | undefined;
  minutes: number | undefined;
} {
  const minutesArg = args.find((arg) => arg.startsWith("--minutes="));
  const commands = args.filter((arg) => arg !== minutesArg);
  const unknown = commands.find(
    (arg) => !(COMMANDS as readonly string[]).includes(arg),
  );
  if (unknown) throw new Error(`Option inconnue : ${unknown} (voir --help).`);
  if (commands.length > 1) {
    throw new Error("Une seule étape à la fois (voir --help).");
  }
  const command = commands[0] as Command | undefined;

  if (!minutesArg) return { command, minutes: undefined };
  // Without this, a forgotten step would silently reset the weekend.
  if (!STEPS.some((step) => step.command === command)) {
    throw new Error(
      "--minutes s'utilise avec --sprint-qualifying, --qualifying, --sprint ou --race.",
    );
  }
  const minutes = Number(minutesArg.slice("--minutes=".length));
  if (!(minutes > 0 && minutes <= 180)) {
    throw new Error("--minutes attend un nombre entre 0 et 180.");
  }
  return { command, minutes };
}

async function runCommand(
  command: Command | undefined,
  minutes: number | undefined,
): Promise<void> {
  switch (command) {
    case undefined:
      return createDemoWeekend();
    case "--sprint":
      return liveCommand("SPRINT", minutes ?? SESSION_MINUTES.SPRINT);
    case "--sprint-qualifying":
      return qualifyingCommand(
        "SPRINT_QUALIFYING",
        minutes ?? SESSION_MINUTES.SPRINT_QUALIFYING,
      );
    case "--qualifying":
      return qualifyingCommand("QUALIFYING", minutes ?? SESSION_MINUTES.QUALIFYING);
    case "--race":
      return liveCommand("RACE", minutes ?? SESSION_MINUTES.RACE);
    case "--penalty":
      return penaltyCommand();
    case "--final":
      return finalCommand();
    case "--lock":
      return lockCommand();
    case "--result":
      return resultCommand();
    case "--cleanup":
      return log(
        (await deleteDemoGrandPrix(DEMO_EXTERNAL_ID))
          ? "week-end de démonstration supprimé."
          : "aucun week-end de démonstration à supprimer.",
      );
  }
}

async function main(): Promise<void> {
  const { command, minutes } = parseArguments(process.argv.slice(2));
  if (command === "--help") return printHelp();

  // The helper logs and swallows errors: keep ours to set the exit code.
  let failure: unknown;
  const done = await withAdvisoryLock(DEMO_LOCK, "demo:weekend", async () => {
    try {
      await runCommand(command, minutes);
    } catch (error) {
      failure = error;
    }
    return true;
  });
  if (failure) throw failure;
  if (!done) {
    throw new Error("Une autre étape est en cours : attends qu'elle finisse.");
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
    await closeAdvisoryLockClient();
    await closeDb();
  });
