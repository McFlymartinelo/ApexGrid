import "dotenv/config";

import { createInterface, type Interface } from "node:readline/promises";

import { and, asc, eq, inArray, like, lt, max, ne } from "drizzle-orm";

import { createSessionToken } from "../src/lib/auth/session";
import { SESSION_COOKIE_NAME } from "../src/lib/auth/constants";
import { BADGE_LABELS, BADGE_TYPES } from "../src/lib/badges";
import {
  answerChallenge,
  createChallenge,
  getChallengesView,
} from "../src/lib/challenges-service";
import { buildOfficialSessionResult } from "../src/lib/classification";
import { closeDb, getDb } from "../src/lib/db";
import {
  driverOdds,
  driverStandings,
  drivers,
  gameChallenges,
  grandsPrix,
  leagueAwards,
  leagueMembers,
  leagues,
  liveSessionScores,
  notificationLog,
  paddockDuels,
  paddockPicks,
  predictions,
  scoreAdjustments,
  seasons,
  sessionResults,
  sessionScores,
  sessions,
  users,
} from "../src/lib/db/schema";
import {
  POSITION_BETS,
  SESSION_LABELS,
  type PaddockDnfBucket,
  type SessionType,
} from "../src/lib/domain";
import { EMPTY_PICKS, type DraftPicks } from "../src/lib/grid-picks";
import { activateJoker } from "../src/lib/jokers-service";
import type { JokerType } from "../src/lib/jokers";
import { applyLateSwap } from "../src/lib/late-swap-service";
import { getLeaguesView } from "../src/lib/leagues";
import { ingestLiveSnapshot } from "../src/lib/live/service";
import { generateDefaultOdds } from "../src/lib/odds";
import { ensurePaddockDuelForSession } from "../src/lib/paddock-service";
import type { ExtraSessionJson } from "../src/lib/practice-types";
import {
  validatePredictionWrite,
  type PredictionWriteReason,
} from "../src/lib/prediction-write";
import { upsertBlock } from "../src/lib/race-intelligence/service";
import {
  finalizeSession,
  recalculateSessionScores,
  storeSessionResult,
} from "../src/lib/results/service";
import type { StoredResultPayload } from "../src/lib/results/types";
import { computeRevealAtUtc } from "../src/lib/session-status";
import { getWeekendView } from "../src/lib/weekend";
import {
  createRandom,
  penalizeWinner,
  simulateRace,
  simulateTimedSession,
  simulateWeather,
  toLiveSnapshot,
  toQualifyingPayload,
  toRacePayload,
  type RaceSimulation,
  type SimDriver,
  type TimedDriver,
} from "./lib/race-simulator";

/**
 * Plays one complete, fictional Grand Prix on the LOCAL database, through the
 * application's own services: practice, Sprint, Qualifying, late swap, live
 * race, results, post-race penalty, final scores. Bots fill a test league so
 * every screen has something to show, and each step is checked.
 *
 *   npm run demo:gp                 # step by step, press Enter to move on
 *   npm run demo:gp -- --auto       # no pause, also plays for the real users
 *   npm run demo:gp -- --cleanup    # remove everything the script created
 *
 * Options: --seed=N, --speed=N (live speed), --url=http://localhost:3000
 */

const GP_EXTERNAL_ID = "demo:gp";
const GP_ROUND = 97;
const GP_NAME = "Grand Prix de test";
const LEAGUE_NAME = "GP de test";
const LEAGUE_CODE = "GPTEST97";
const BOT_DOMAIN = "gp-demo.invalid";
/** Any value enables the live status; far above real OpenF1 keys. */
const LIVE_KEYS = { SPRINT: 990_000_001, RACE: 990_000_002 } as const;
const RACE_LAPS = 58;
const SPRINT_LAPS = 19;
const MINUTE = 60_000;

const BOTS = {
  oracle: "Oracle (bot)",
  second: "Éternel 2e (bot)",
  blackCat: "Chat noir (bot)",
  drs: "Turbo DRS (bot)",
  swapper: "Undercut (bot)",
  paddock: "Paddock seul (bot)",
  absent: "Absent (bot)",
} as const;
type BotKey = keyof typeof BOTS;

type Entrant = SimDriver & {
  id: string;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
};

type Player = { id: string; displayName: string; email: string };

type Weekend = {
  gpId: string;
  seasonId: string;
  leagueId: string;
  entrants: Entrant[];
  sessionIds: Record<SessionType, string>;
  bots: Record<BotKey, Player>;
  humans: Player[];
};

type Script = {
  qualifying: TimedDriver[];
  sprintQualifying: TimedDriver[];
  practice: TimedDriver[];
  sprint: RaceSimulation;
  race: RaceSimulation;
  payloads: {
    QUALIFYING: StoredResultPayload;
    SPRINT: StoredResultPayload;
    /** Provisional race result, before the penalty. */
    RACE: StoredResultPayload;
    RACE_FINAL: StoredResultPayload;
  };
};

/* -------------------------------------------------------------------------- */
/* Command line                                                               */
/* -------------------------------------------------------------------------- */

const args = process.argv.slice(2);

function numberOption(name: string, fallback: number): number {
  const raw = args.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`--${name} attend un nombre positif.`);
  }
  return value;
}

const AUTO = args.includes("--auto");
const appUrl = (
  args.find((arg) => arg.startsWith("--url="))?.slice("--url=".length) ??
  process.env.APP_URL ??
  "http://localhost:3000"
).replace(/\/+$/, "");

function assertKnownOptions(): void {
  const known = /^--(auto|cleanup|help|seed=.+|speed=.+|url=.+)$/;
  const unknown = args.find((arg) => !known.test(arg));
  if (unknown) throw new Error(`Option inconnue : ${unknown}`);
}

/** Everyone in the database joins the test league: never run it remotely. */
function assertLocalDatabase(): void {
  const host = new URL(process.env.DATABASE_URL ?? "postgres://absent").hostname;
  if (
    process.env.NODE_ENV === "production" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(host)
  ) {
    throw new Error(
      `Base « ${host} » refusée : ce script ne tourne que sur une base locale. En production, utilise demo:weekend.`,
    );
  }
}

/* -------------------------------------------------------------------------- */
/* Checks                                                                     */
/* -------------------------------------------------------------------------- */

const failures: string[] = [];
let checkCount = 0;

function check(label: string, ok: boolean, detail?: string): void {
  checkCount += 1;
  if (!ok) failures.push(detail ? `${label} (${detail})` : label);
  console.log(`   ${ok ? "✓" : "✗"} ${label}${!ok && detail ? ` : ${detail}` : ""}`);
}

function title(text: string): void {
  console.log(`\n━━ ${text}`);
}

/* -------------------------------------------------------------------------- */
/* Cleanup                                                                    */
/* -------------------------------------------------------------------------- */

async function cleanup(): Promise<boolean> {
  const db = getDb();
  const gps = await db
    .select({ id: grandsPrix.id })
    .from(grandsPrix)
    .where(eq(grandsPrix.externalId, GP_EXTERNAL_ID));

  if (gps.length > 0) {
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
    await db
      .delete(grandsPrix)
      .where(eq(grandsPrix.externalId, GP_EXTERNAL_ID));
  }

  await db.delete(leagues).where(eq(leagues.inviteCode, LEAGUE_CODE));
  await db.delete(users).where(like(users.email, `%@${BOT_DOMAIN}`));
  return gps.length > 0;
}

/* -------------------------------------------------------------------------- */
/* Setup                                                                      */
/* -------------------------------------------------------------------------- */

/** Championship order, two cars per team, numbered drivers only. */
async function loadEntrants(seasonId: string): Promise<Entrant[]> {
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
  if (entrants.length < 14) {
    throw new Error(
      `Seulement ${entrants.length} pilotes utilisables. Lance d'abord « npm run db:sync ».`,
    );
  }
  return entrants;
}

function writeScript(entrants: readonly Entrant[], seed: number): Script {
  const random = createRandom(seed);
  const practice = simulateTimedSession(entrants, random);
  const sprintQualifying = simulateTimedSession(entrants, random);
  const qualifying = simulateTimedSession(entrants, random);
  const sprint = simulateRace({
    type: "SPRINT",
    grid: sprintQualifying,
    paceOrder: entrants,
    totalLaps: SPRINT_LAPS,
    retirements: 1,
    safetyCar: false,
    random,
  });
  const race = simulateRace({
    type: "RACE",
    grid: qualifying,
    paceOrder: entrants,
    totalLaps: RACE_LAPS,
    retirements: 3,
    safetyCar: true,
    random,
  });
  const racePayload = toRacePayload(race, qualifying[0]!.driver.externalId);

  return {
    qualifying,
    sprintQualifying,
    practice,
    sprint,
    race,
    payloads: {
      QUALIFYING: toQualifyingPayload(qualifying),
      SPRINT: toRacePayload(sprint, sprintQualifying[0]!.driver.externalId),
      RACE: racePayload,
      RACE_FINAL: penalizeWinner(racePayload),
    },
  };
}

function practiceJson(
  type: ExtraSessionJson["type"],
  order: readonly TimedDriver[],
  entrants: readonly Entrant[],
  startsAt: Date,
): ExtraSessionJson {
  const byNumber = new Map(entrants.map((driver) => [driver.number, driver]));
  const best = order[0]!.lapSec;
  return {
    type,
    startsAtUtc: startsAt.toISOString(),
    endsAtUtc: new Date(startsAt.getTime() + 60 * MINUTE).toISOString(),
    result: {
      sessionKey: LIVE_KEYS.RACE,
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

async function createWeekend(
  entrants: Entrant[],
  seasonId: string,
  script: Script,
): Promise<Weekend> {
  const db = getDb();
  const now = Date.now();
  const at = (minutes: number) => new Date(now + minutes * MINUTE);

  // Real 2026 sprint format: the Sprint comes first, and the race predictions
  // lock when Qualifying starts. The script moves the clock itself.
  const plan = [
    { type: "SPRINT", start: 24 * 60, end: 25 * 60, lock: 23 * 60 },
    { type: "QUALIFYING", start: 28 * 60, end: 29 * 60, lock: 28 * 60 },
    { type: "RACE", start: 48 * 60, end: 50 * 60, lock: 28 * 60 },
  ] as const;

  const [grandPrix] = await db
    .insert(grandsPrix)
    .values({
      seasonId,
      externalId: GP_EXTERNAL_ID,
      round: GP_ROUND,
      name: GP_NAME,
      circuitName: "Yas Marina Circuit",
      circuitExternalId: "yas_marina",
      country: "Émirats arabes unis",
      timezone: "Asia/Dubai",
      startsAtUtc: at(-180),
      endsAtUtc: at(50 * 60),
      extraSessionsJson: [
        practiceJson("FP1", script.practice, entrants, at(-180)),
        practiceJson(
          "SPRINT_QUALIFYING",
          script.sprintQualifying,
          entrants,
          at(-90),
        ),
      ],
    })
    .returning({ id: grandsPrix.id });
  const gpId = grandPrix!.id;

  const rows = await db
    .insert(sessions)
    .values(
      plan.map((item) => {
        const timing = {
          type: item.type,
          startsAtUtc: at(item.start),
          endsAtUtc: at(item.end),
          lockAtUtc: at(item.lock),
        };
        return {
          ...timing,
          grandPrixId: gpId,
          revealAtUtc: computeRevealAtUtc(timing),
          // The Paddock duel can only be created on LOCKED, unpublished races.
          status: "LOCKED" as const,
          openf1SessionKey:
            item.type === "QUALIFYING" ? null : LIVE_KEYS[item.type],
        };
      }),
    )
    .returning({ id: sessions.id, type: sessions.type });
  const sessionIds = Object.fromEntries(
    rows.map((row) => [row.type, row.id]),
  ) as Record<SessionType, string>;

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
    rows.flatMap((session) =>
      odds.map(({ driverExternalId, ...values }) => ({
        ...values,
        sessionId: session.id,
        driverId: idByExternal.get(driverExternalId)!,
      })),
    ),
  );

  const duel = await ensurePaddockDuelForSession(sessionIds.RACE);
  check("Duel Paddock généré", duel.created, duel.created ? undefined : duel.reason);

  await db
    .update(sessions)
    .set({ status: "OPEN", oddsPublishedAt: new Date() })
    .where(eq(sessions.grandPrixId, gpId));

  const humans = await db
    .select({ id: users.id, displayName: users.displayName, email: users.email })
    .from(users)
    .orderBy(asc(users.createdAt));
  const botKeys = Object.keys(BOTS) as BotKey[];
  const botRows = await db
    .insert(users)
    .values(
      botKeys.map((key) => ({
        email: `${key.toLowerCase()}@${BOT_DOMAIN}`,
        displayName: BOTS[key],
        avatarSeed: key.slice(0, 2).toUpperCase(),
      })),
    )
    .returning({
      id: users.id,
      displayName: users.displayName,
      email: users.email,
    });
  const bots = Object.fromEntries(
    botKeys.map((key) => [
      key,
      botRows.find((row) => row.displayName === BOTS[key])!,
    ]),
  ) as Record<BotKey, Player>;

  const [league] = await db
    .insert(leagues)
    .values({
      ownerId: humans[0]?.id ?? bots.oracle.id,
      seasonId,
      name: LEAGUE_NAME,
      inviteCode: LEAGUE_CODE,
    })
    .returning({ id: leagues.id });
  await db
    .insert(leagueMembers)
    .values(
      [...humans, ...botRows].map((user) => ({
        leagueId: league!.id,
        userId: user.id,
      })),
    );

  return {
    gpId,
    seasonId,
    leagueId: league!.id,
    entrants,
    sessionIds,
    bots,
    humans,
  };
}

/* -------------------------------------------------------------------------- */
/* Predictions                                                                */
/* -------------------------------------------------------------------------- */

/** Same validation and same row shape as the `savePrediction` server action. */
async function savePicks(
  weekend: Weekend,
  type: SessionType,
  userId: string,
  picks: DraftPicks,
): Promise<PredictionWriteReason | "OK"> {
  const db = getDb();
  const [session] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.id, weekend.sessionIds[type]));
  const ids = new Map(
    weekend.entrants.map((driver) => [driver.externalId, driver.id]),
  );
  const now = new Date();
  const decision = validatePredictionWrite({
    sessionType: type,
    timing: { ...session!, liveEnabled: session!.openf1SessionKey !== null },
    picks,
    oddsPublished: session!.oddsPublishedAt !== null,
    allowedDriverIds: new Set(ids.keys()),
    oddsDriverIds: new Set(ids.keys()),
    now,
  });
  if (!decision.ok) return decision.reason;

  const id = (externalId: string | null) =>
    externalId ? (ids.get(externalId) ?? null) : null;
  await db
    .insert(predictions)
    .values({
      userId,
      sessionId: session!.id,
      p1DriverId: id(picks.p1)!,
      p2DriverId: id(picks.p2)!,
      p3DriverId: id(picks.p3)!,
      p4DriverId: id(picks.p4),
      p5DriverId: id(picks.p5),
      p6DriverId: id(picks.p6),
      p7DriverId: id(picks.p7),
      p8DriverId: id(picks.p8),
      p9DriverId: id(picks.p9),
      p10DriverId: id(picks.p10),
      poleDriverId: id(picks.pole),
      fastestLapDriverId: id(picks.fastest_lap),
      dnfDriverId: id(picks.dnf),
      submittedAtUtc: now,
      updatedAtUtc: now,
    })
    .onConflictDoNothing();
  return "OK";
}

function picksFrom(
  type: SessionType,
  order: readonly string[],
  facts: Pick<DraftPicks, "pole" | "fastest_lap" | "dnf">,
): DraftPicks {
  const picks: DraftPicks = { ...EMPTY_PICKS };
  POSITION_BETS.slice(0, type === "QUALIFYING" ? 3 : 10).forEach(
    (bet, index) => {
      picks[bet] = order[index]!;
    },
  );
  if (type !== "QUALIFYING") {
    picks.pole = facts.pole;
    picks.dnf = facts.dnf;
  }
  if (type === "RACE") picks.fastest_lap = facts.fastest_lap;
  return picks;
}

function truthOf(payload: StoredResultPayload) {
  const official = buildOfficialSessionResult(payload);
  const order = payload.rows
    .filter((row) => row.position !== null)
    .sort((a, b) => a.position! - b.position!)
    .map((row) => row.driverExternalId);
  const firstOut = payload.rows
    .filter((row) => row.position === null)
    .sort((a, b) => (a.lapsCompleted ?? 0) - (b.lapsCompleted ?? 0))[0];
  return {
    order,
    firstOut: firstOut?.driverExternalId ?? null,
    facts: {
      pole: payload.poleDriverExternalId,
      fastest_lap: official.fastestLapWinnerDriverId,
      dnf: firstOut?.driverExternalId ?? null,
    },
  };
}

/** A believable grid: championship order with neighbours shuffled around. */
function plausibleOrder(
  entrants: readonly Entrant[],
  random: () => number,
): string[] {
  return entrants
    .map((driver, index) => ({
      id: driver.externalId,
      rank: index + random() * 5,
    }))
    .sort((a, b) => a.rank - b.rank)
    .map((item) => item.id);
}

async function fillPlausible(
  weekend: Weekend,
  type: SessionType,
  userId: string,
  random: () => number,
): Promise<PredictionWriteReason | "OK"> {
  const order = plausibleOrder(weekend.entrants, random);
  return savePicks(
    weekend,
    type,
    userId,
    picksFrom(type, order, {
      pole: order[0]!,
      fastest_lap: order[1]!,
      dnf: order[order.length - 1]!,
    }),
  );
}

async function useJoker(
  weekend: Weekend,
  player: Player,
  type: SessionType,
  joker: JokerType,
): Promise<void> {
  const result = await activateJoker({
    userId: player.id,
    sessionId: weekend.sessionIds[type],
    type: joker,
  });
  check(
    `Joker ${joker} posé par ${player.displayName}`,
    result.ok,
    result.ok ? undefined : result.error,
  );
}

async function savePaddock(
  weekend: Weekend,
  userId: string,
  pick: {
    duelDriverId: string | null;
    safetyCarDeployed: boolean;
    dnfBucket: PaddockDnfBucket;
  },
): Promise<void> {
  await getDb()
    .insert(paddockPicks)
    .values({ userId, sessionId: weekend.sessionIds.RACE, ...pick })
    .onConflictDoNothing();
}

/** Bots know the script, which makes every scoring rule show up on purpose. */
async function fillBots(
  weekend: Weekend,
  script: Script,
  random: () => number,
): Promise<void> {
  const db = getDb();
  const { bots } = weekend;

  for (const type of ["SPRINT", "QUALIFYING", "RACE"] as const) {
    const truth = truthOf(
      type === "RACE" ? script.payloads.RACE_FINAL : script.payloads[type],
    );
    const [p1, p2, p3, ...rest] = truth.order as [string, string, string, ...string[]];

    const outcomes = [
      // Right drivers, every position wrong.
      await savePicks(weekend, type, bots.second.id,
        picksFrom(type, [p2, p3, p1, ...rest], truth.facts)),
      await savePicks(weekend, type, bots.oracle.id,
        picksFrom(type, truth.order, truth.facts)),
      // Winner = first retirement.
      await savePicks(weekend, type, bots.blackCat.id,
        picksFrom(
          type,
          truth.firstOut ? [truth.firstOut, ...truth.order] : [p3, ...rest],
          { ...truth.facts, fastest_lap: p2 },
        )),
      await fillPlausible(weekend, type, bots.drs.id, random),
      // P3 is wrong until the late swap fixes it.
      await savePicks(weekend, type, bots.swapper.id,
        picksFrom(
          type,
          [p1, p2, rest[rest.length - 1]!, ...rest.slice(0, 7)],
          truth.facts,
        )),
    ];
    const refused = outcomes.filter((outcome) => outcome !== "OK");
    check(
      `${SESSION_LABELS[type]} : 5 grilles de bots acceptées`,
      refused.length === 0,
      refused.join(", "),
    );
  }

  await useJoker(weekend, bots.drs, "RACE", "DRS_DOUBLE");
  await useJoker(weekend, bots.blackCat, "RACE", "SUPER_SOFT_DNF_SHIELD");

  const [duel] = await db
    .select()
    .from(paddockDuels)
    .where(eq(paddockDuels.sessionId, weekend.sessionIds.RACE));
  const externalOf = (id: string) =>
    weekend.entrants.find((driver) => driver.id === id)?.externalId ?? "";
  const { order } = truthOf(script.payloads.RACE_FINAL);
  const rank = (id: string) => {
    const index = order.indexOf(externalOf(id));
    return index === -1 ? 99 : index;
  };
  const winner = duel
    ? rank(duel.driverAId) <= rank(duel.driverBId)
      ? duel.driverAId
      : duel.driverBId
    : null;
  const loser = duel
    ? winner === duel.driverAId
      ? duel.driverBId
      : duel.driverAId
    : null;

  // Three retirements and a Safety Car: "2_3" and "oui" are the right answers.
  const right = {
    duelDriverId: winner,
    safetyCarDeployed: true,
    dnfBucket: "2_3",
  } as const;
  await savePaddock(weekend, bots.oracle.id, right);
  await savePaddock(weekend, bots.paddock.id, right);
  await savePaddock(weekend, bots.blackCat.id, {
    duelDriverId: loser,
    safetyCarDeployed: false,
    dnfBucket: "0_1",
  });

  // One settled bot duel, plus an invitation waiting for each real player
  // (five sent challenges at most per challenger).
  const raceId = weekend.sessionIds.RACE;
  await createChallenge({
    userId: bots.oracle.id,
    sessionId: raceId,
    opponentId: bots.blackCat.id,
    driverExternalId: order[0]!,
    message: "Je le sens bien.",
  });
  for (const human of weekend.humans.slice(0, 4)) {
    await createChallenge({
      userId: bots.oracle.id,
      sessionId: raceId,
      opponentId: human.id,
      driverExternalId: order[2]!,
      message: "Tu relèves le défi ?",
    });
  }
  await answerPendingChallenges(weekend, Object.values(bots));
}

async function answerPendingChallenges(
  weekend: Weekend,
  players: readonly Player[],
): Promise<void> {
  const rows = await getDb()
    .select()
    .from(gameChallenges)
    .where(
      and(
        eq(gameChallenges.sessionId, weekend.sessionIds.RACE),
        inArray(
          gameChallenges.opponentId,
          players.map((player) => player.id),
        ),
      ),
    );
  for (const row of rows.filter((item) => item.opponentDriverId === null)) {
    const reply = weekend.entrants.find(
      (driver) => driver.id !== row.challengerDriverId,
    )!;
    const result = await answerChallenge({
      userId: row.opponentId,
      challengeId: row.id,
      driverExternalId: reply.externalId,
    });
    check("Défi relevé", result.ok, result.ok ? undefined : result.error);
  }
}

/* -------------------------------------------------------------------------- */
/* Weekend steps                                                              */
/* -------------------------------------------------------------------------- */

/** Moves the session clock so that it locks now and starts in `leadMinutes`. */
async function lockSession(
  weekend: Weekend,
  type: SessionType,
  leadMinutes: number,
): Promise<void> {
  const now = new Date();
  const startsAtUtc = new Date(now.getTime() + leadMinutes * MINUTE);
  await getDb()
    .update(sessions)
    .set({
      status: "LOCKED",
      lockAtUtc: now,
      startsAtUtc,
      endsAtUtc: new Date(startsAtUtc.getTime() + 120 * MINUTE),
      revealAtUtc: computeRevealAtUtc({ type, startsAtUtc, lockAtUtc: now }),
    })
    .where(eq(sessions.id, weekend.sessionIds[type]));

  const late = await savePicks(weekend, type, weekend.bots.absent.id, {
    ...EMPTY_PICKS,
  });
  check(
    `${SESSION_LABELS[type]} verrouillée, grille tardive refusée`,
    late === "STATUS_NOT_OPEN",
    late,
  );
}

async function visibleBotGrids(
  weekend: Weekend,
  type: SessionType,
): Promise<number> {
  const view = await getLeaguesView(weekend.bots.absent.id, {
    leagueId: weekend.leagueId,
    sessionType: type,
  });
  // Mid-season, the leagues page shows the real current weekend instead.
  if (view?.weekend?.grandPrix.id !== weekend.gpId) return -1;
  return view.memberGrids.filter((grid) => grid.picks !== null).length;
}

async function checkGridVisibility(
  weekend: Weekend,
  type: SessionType,
  expected: "masquées" | "révélées",
): Promise<void> {
  const visible = await visibleBotGrids(weekend, type);
  if (visible === -1) {
    console.log("   - Grilles des ligues non vérifiées : un autre GP est en cours.");
    return;
  }
  check(
    `${SESSION_LABELS[type]} : grilles des autres ${expected}`,
    expected === "masquées" ? visible === 0 : visible >= 5,
    `${visible} visible(s)`,
  );
}

async function playLive(
  weekend: Weekend,
  type: "SPRINT" | "RACE",
  race: RaceSimulation,
  delayMs: number,
): Promise<void> {
  const db = getDb();
  const sessionId = weekend.sessionIds[type];
  const now = new Date();
  await db
    .update(sessions)
    .set({
      status: "LIVE",
      startsAtUtc: now,
      endsAtUtc: new Date(now.getTime() + 120 * MINUTE),
      revealAtUtc: now,
    })
    .where(eq(sessions.id, sessionId));

  const codes = new Map(
    weekend.entrants.map((driver) => [driver.number, driver.code]),
  );
  let degraded = 0;
  let retired = 0;
  for (const state of race.laps) {
    const result = await ingestLiveSnapshot({
      sessionId,
      snapshot: toLiveSnapshot(race, state.lap),
    });
    if (!result.ok) degraded += 1;

    const out = state.cars.filter((car) => car.retired);
    const events = [
      state.safetyCarOnTrack ? "🟡 SC" : "",
      out.length > retired
        ? `❌ ${out.slice(retired).map((car) => codes.get(car.driver.number)).join(", ")}`
        : "",
    ].join(" ");
    retired = out.length;
    if (state.lap === 1 || state.lap % 5 === 0 || state.lap === race.laps.length || events.trim()) {
      const top = state.cars
        .slice(0, 5)
        .map((car) => codes.get(car.driver.number))
        .join(" ");
      console.log(
        `   T${String(state.lap).padStart(2)}/${race.laps.length}  ${top}  ${events}`,
      );
    }
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  check(
    `${race.laps.length} tours de direct ingérés`,
    degraded === 0,
    `${degraded} refusé(s)`,
  );
}

async function storeRaceAnalysis(
  weekend: Weekend,
  type: "SPRINT" | "RACE",
  race: RaceSimulation,
  random: () => number,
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
    await upsertBlock({
      sessionId: weekend.sessionIds[type],
      block,
      payload,
      source: "DERIVED",
    });
  }
}

/** Ends the session and publishes a result, exactly like the admin page. */
async function publishResult(
  weekend: Weekend,
  type: SessionType,
  payload: StoredResultPayload,
): Promise<void> {
  const db = getDb();
  const sessionId = weekend.sessionIds[type];
  await db
    .update(sessions)
    .set({ endsAtUtc: new Date() })
    .where(and(eq(sessions.id, sessionId), lt(sessions.startsAtUtc, new Date())));
  await storeSessionResult({ sessionId, payload, source: "MANUAL" });
  const outcome = await recalculateSessionScores(sessionId);
  check(
    `${SESSION_LABELS[type]} : résultat publié et scores calculés`,
    outcome.ok,
    outcome.ok ? undefined : outcome.reason,
  );
  if (outcome.ok) {
    console.log(
      `     ${outcome.scored} joueur(s), ${outcome.adjustments} ajustement(s), ${outcome.notified} notification(s)`,
    );
  }
}

async function scoresOf(sessionId: string): Promise<Map<string, number>> {
  const rows = await getDb()
    .select({ userId: sessionScores.userId, points: sessionScores.pointsAwarded })
    .from(sessionScores)
    .where(eq(sessionScores.sessionId, sessionId));
  return new Map(rows.map((row) => [row.userId, row.points]));
}

async function awardsOf(weekend: Weekend) {
  return getDb()
    .select({
      type: leagueAwards.badgeType,
      userId: leagueAwards.userId,
      status: leagueAwards.status,
    })
    .from(leagueAwards)
    .where(
      and(
        eq(leagueAwards.leagueId, weekend.leagueId),
        eq(leagueAwards.sessionId, weekend.sessionIds.RACE),
      ),
    );
}

/* -------------------------------------------------------------------------- */
/* Pages                                                                      */
/* -------------------------------------------------------------------------- */

let serverAvailable: boolean | null = null;

/** Opens the real pages as one signed-in player, when the app is running. */
async function checkPages(weekend: Weekend, type: SessionType): Promise<void> {
  if (serverAvailable === null) {
    serverAvailable = await fetch(`${appUrl}/api/health`, {
      signal: AbortSignal.timeout(60_000),
    })
      .then((response) => response.ok)
      .catch(() => false);
    if (!serverAvailable) {
      console.log(
        `   - Pages non vérifiées : aucune app sur ${appUrl} (npm run dev, ou --url=…).`,
      );
    }
  }
  const secret = process.env.SESSION_SECRET;
  if (!serverAvailable || !secret) return;

  const viewer = weekend.humans[0] ?? weekend.bots.oracle;
  const token = await createSessionToken({ userId: viewer.id, secret });
  const gp = `gp=${weekend.gpId}&session=${type}`;
  const league = `league=${weekend.leagueId}&session=${type}`;
  const paths = [
    { path: `/gp?${gp}`, contains: GP_NAME },
    { path: `/grid?${gp}`, contains: null },
    { path: `/leagues?${league}`, contains: LEAGUE_NAME },
    { path: `/leagues?${league}&segment=live`, contains: LEAGUE_NAME },
    { path: "/games", contains: null },
    { path: "/calendar", contains: null },
    { path: "/profile", contains: null },
  ];
  const problems: string[] = [];
  for (const { path, contains } of paths) {
    const page = path.split("?")[0]!;
    try {
      const response = await fetch(`${appUrl}${path}`, {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
        redirect: "manual",
        signal: AbortSignal.timeout(90_000),
      });
      const body = await response.text();
      if (response.status !== 200) problems.push(`${page} HTTP ${response.status}`);
      else if (body.includes("Impossible d&#x27;afficher cette vue"))
        problems.push(`${page} en erreur`);
      else if (contains && !body.includes(contains))
        problems.push(`${page} sans « ${contains} » (autre base ?)`);
    } catch (error) {
      problems.push(`${page} ${error instanceof Error ? error.message : "injoignable"}`);
    }
  }
  check(`${paths.length} pages de l'app répondent`, problems.length === 0, problems.join(" ; "));
}

/* -------------------------------------------------------------------------- */
/* Scenario                                                                   */
/* -------------------------------------------------------------------------- */

class Stopped extends Error {}

async function pause(prompt: Interface | null, message: string): Promise<void> {
  if (!prompt) return;
  const answer = await prompt.question(`\n👉 ${message}\n   [Entrée] continuer, [q] arrêter : `);
  if (answer.trim().toLowerCase() === "q") throw new Stopped();
}

async function warnAboutOlderRaces(seasonId: string): Promise<void> {
  const rows = await getDb()
    .select({ name: grandsPrix.name })
    .from(sessions)
    .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .where(
      and(
        eq(grandsPrix.seasonId, seasonId),
        eq(sessions.type, "RACE"),
        ne(sessions.status, "FINAL"),
        ne(grandsPrix.externalId, GP_EXTERNAL_ID),
        lt(sessions.startsAtUtc, new Date(Date.now() + 48 * 60 * MINUTE)),
      ),
    );
  if (rows.length > 0) {
    console.log(
      `   ⚠ Course(s) réelle(s) pas encore FINAL : ${rows.map((row) => row.name).join(", ")}.\n` +
        "     La page Jeux affichera les défis de celle-ci, pas ceux du GP de test.",
    );
  }
}

async function run(prompt: Interface | null): Promise<void> {
  const db = getDb();
  const seed = Math.floor(numberOption("seed", (Date.now() % 100_000) + 1));
  const speed = numberOption("speed", 1);
  const lapDelay = AUTO ? 0 : 2_000 / speed;
  const random = createRandom(seed + 1);

  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) {
    throw new Error("Aucune saison active : lance db:seed puis db:sync.");
  }

  title(`1. Ouverture du week-end (seed ${seed})`);
  if (await cleanup()) console.log("   GP de test précédent supprimé.");
  const entrants = await loadEntrants(season.id);
  const script = writeScript(entrants, seed);
  const weekend = await createWeekend(entrants, season.id, script);
  await fillBots(weekend, script, random);
  await checkGridVisibility(weekend, "RACE", "masquées");
  await warnAboutOlderRaces(season.id);

  const link = (page: string, type: SessionType) =>
    `${appUrl}/${page}?gp=${weekend.gpId}&session=${type}`;
  const leagueLink = `${appUrl}/leagues?league=${weekend.leagueId}`;
  console.log(`\n   Week-end : ${link("gp", "RACE")}`);
  console.log(`   Ma grille : ${link("grid", "RACE")}`);
  console.log(`   Ligue     : ${leagueLink}`);
  console.log(
    `   Comptes   : ${weekend.humans.map((user) => user.email).join(", ") || "aucun (lance db:seed)"}`,
  );
  await checkPages(weekend, "RACE");

  const fillHumans = async (type: SessionType) => {
    if (!AUTO) return;
    for (const human of weekend.humans) {
      await fillPlausible(weekend, type, human.id, random);
    }
  };

  await pause(
    prompt,
    "Remplis tes grilles Sprint, Qualifications et Course, le Paddock, un joker et ton défi (page Jeux).",
  );

  title("2. Sprint");
  await fillHumans("SPRINT");
  await lockSession(weekend, "SPRINT", 0);
  await checkGridVisibility(weekend, "SPRINT", "révélées");
  if (prompt) console.log(`   Direct : ${leagueLink}&segment=live`);
  await playLive(weekend, "SPRINT", script.sprint, lapDelay);
  await storeRaceAnalysis(weekend, "SPRINT", script.sprint, random);
  await publishResult(weekend, "SPRINT", script.payloads.SPRINT);

  await pause(
    prompt,
    "Regarde le résultat du Sprint. Dernière chance pour les grilles Qualifications et Course.",
  );

  title("3. Qualifications (verrouille aussi la course)");
  await fillHumans("QUALIFYING");
  await fillHumans("RACE");
  await answerPendingChallenges(
    weekend,
    AUTO
      ? [...Object.values(weekend.bots), ...weekend.humans]
      : Object.values(weekend.bots),
  );
  await lockSession(weekend, "QUALIFYING", 0);
  await lockSession(weekend, "RACE", 24 * 60);
  await publishResult(weekend, "QUALIFYING", script.payloads.QUALIFYING);
  await checkGridVisibility(weekend, "RACE", "masquées");

  const swap = await applyLateSwap({
    userId: weekend.bots.swapper.id,
    sessionId: weekend.sessionIds.RACE,
    slot: "p3",
    newDriverExternalId: truthOf(script.payloads.RACE_FINAL).order[2]!,
  });
  check("Échange tardif appliqué", swap.ok, swap.ok ? undefined : swap.error);
  await checkPages(weekend, "QUALIFYING");

  await pause(
    prompt,
    "Fenêtre d'échange tardif ouverte : tu peux remplacer un pilote de ton podium. Ensuite, départ de la course.",
  );

  title("4. Course en direct");
  if (prompt) console.log(`   Direct : ${leagueLink}&segment=live`);
  await playLive(weekend, "RACE", script.race, lapDelay);
  await checkGridVisibility(weekend, "RACE", "révélées");
  const liveRows = await db
    .select()
    .from(liveSessionScores)
    .where(eq(liveSessionScores.sessionId, weekend.sessionIds.RACE));
  await checkPages(weekend, "RACE");

  title("5. Résultat provisoire");
  await storeRaceAnalysis(weekend, "RACE", script.race, random);
  await publishResult(weekend, "RACE", script.payloads.RACE);
  const provisional = await scoresOf(weekend.sessionIds.RACE);
  const drift = liveRows.filter(
    (row) => provisional.get(row.userId) !== row.livePoints,
  );
  check(
    "Les points du direct sont ceux du résultat",
    liveRows.length > 0 &&
      liveRows.length === provisional.size &&
      drift.length === 0,
    `${drift.length} écart(s), ${liveRows.length}/${provisional.size} joueurs`,
  );

  await pause(
    prompt,
    "Regarde le résultat, l'arrivée animée et la course de ligue. Ensuite, les commissaires pénalisent le vainqueur.",
  );

  title("6. Pénalité après course");
  await publishResult(weekend, "RACE", script.payloads.RACE_FINAL);
  const adjustments = await db
    .select({ userId: scoreAdjustments.userId })
    .from(scoreAdjustments)
    .where(eq(scoreAdjustments.sessionId, weekend.sessionIds.RACE));
  check(
    "Scores corrigés et tracés",
    adjustments.some((row) => row.userId === weekend.bots.oracle.id),
    `${adjustments.length} ajustement(s)`,
  );

  title("7. Résultats définitifs");
  for (const type of ["SPRINT", "QUALIFYING", "RACE"] as const) {
    await finalizeSession(weekend.sessionIds[type]);
  }
  await finalChecks(weekend);
  await checkPages(weekend, "RACE");
  await printRanking(weekend);
}

async function finalChecks(weekend: Weekend): Promise<void> {
  const { bots } = weekend;
  const race = await scoresOf(weekend.sessionIds.RACE);

  const view = await getWeekendView(
    bots.oracle.id,
    "RACE",
    new Date(),
    weekend.gpId,
  );
  check(
    "Les 3 séances sont FINAL",
    view?.sessions.length === 3 &&
      view.sessions.every((session) => session.status === "FINAL"),
  );
  const raceView = view?.sessions.find((session) => session.type === "RACE");
  check("Analyse de course disponible", Boolean(raceView?.analysis));
  const positions = (raceView?.score?.lines ?? []).filter((line) =>
    (POSITION_BETS as readonly string[]).includes(line.bet),
  );
  check(
    "Oracle a les 10 positions exactes",
    positions.length === 10 &&
      positions.every((line) => line.outcome === "EXACT_POSITION"),
  );

  check("Un joueur sans grille n'est pas scoré", !race.has(bots.absent.id));
  check("Le Paddock seul rapporte des points", (race.get(bots.paddock.id) ?? 0) > 0);

  const awards = await awardsOf(weekend);
  const missing = BADGE_TYPES.filter(
    (type) => !awards.some((award) => award.type === type),
  );
  check(
    "Les 3 badges sont attribués et figés",
    missing.length === 0 && awards.every((award) => award.status === "FINAL"),
    missing.map((type) => BADGE_LABELS[type]).join(", "),
  );
  check(
    "« L'Éternel Second » va au bon joueur",
    awards.some(
      (award) =>
        award.type === "L_ETERNEL_SECOND" && award.userId === bots.second.id,
    ),
  );

  const challenges = await getChallengesView(bots.oracle.id, new Date(), {
    sessionId: weekend.sessionIds.RACE,
  });
  const duel = challenges?.cards.find(
    (card) => card.opponent.userId === bots.blackCat.id,
  );
  check(
    "Défi entre bots gagné par Oracle",
    duel?.state === "WON",
    duel?.state ?? "absent",
  );
}

async function printRanking(weekend: Weekend): Promise<void> {
  const totals = new Map<string, number[]>();
  const types = ["SPRINT", "QUALIFYING", "RACE"] as const;
  for (const [index, type] of types.entries()) {
    for (const [userId, points] of await scoresOf(weekend.sessionIds[type])) {
      const row = totals.get(userId) ?? [0, 0, 0];
      row[index] = points;
      totals.set(userId, row);
    }
  }
  const names = new Map(
    [...weekend.humans, ...Object.values(weekend.bots)].map((user) => [
      user.id,
      user.displayName,
    ]),
  );
  const sum = (row: number[]) => row.reduce((total, points) => total + points, 0);

  title("Classement du week-end");
  console.log(`   ${"".padEnd(24)}Sprint  Qualif  Course   Total`);
  for (const [userId, row] of [...totals].sort((a, b) => sum(b[1]) - sum(a[1]))) {
    console.log(
      `   ${(names.get(userId) ?? "?").padEnd(22)}${[...row, sum(row)].map((points) => String(points).padStart(8)).join("")}`,
    );
  }
}

/* -------------------------------------------------------------------------- */

function printHelp(): void {
  console.log(`Joue un Grand Prix fictif complet sur la base locale.

  npm run demo:gp                 pas à pas : Entrée pour passer à l'étape suivante
  npm run demo:gp -- --auto       d'une traite, joue aussi pour les comptes existants
  npm run demo:gp -- --cleanup    supprime tout ce que le script a créé

  --seed=42      rejoue exactement le même week-end
  --speed=4      accélère le direct (1 = 2 s par tour)
  --url=http://localhost:3000   adresse de l'app à vérifier (APP_URL par défaut)`);
}

async function main(): Promise<void> {
  if (args.includes("--help")) return printHelp();
  assertKnownOptions();
  assertLocalDatabase();

  if (args.includes("--cleanup")) {
    console.log(
      (await cleanup())
        ? "[demo:gp] GP de test, ligue et bots supprimés."
        : "[demo:gp] rien à supprimer.",
    );
    return;
  }
  if (!AUTO && !process.stdin.isTTY) {
    throw new Error("Terminal non interactif : ajoute --auto.");
  }

  const prompt = AUTO
    ? null
    : createInterface({ input: process.stdin, output: process.stdout });
  try {
    await run(prompt);
    console.log(
      failures.length === 0
        ? `\n✅ ${checkCount} vérifications réussies.`
        : `\n❌ ${failures.length} échec(s) sur ${checkCount} :\n${failures.map((item) => `   - ${item}`).join("\n")}`,
    );
    if (failures.length > 0) process.exitCode = 1;
  } catch (error) {
    if (!(error instanceof Stopped)) throw error;
    console.log("\nArrêté. Relancer le script repart de zéro.");
  } finally {
    prompt?.close();
  }
  console.log("Nettoyage : npm run demo:gp -- --cleanup");
}

main()
  .catch((error: unknown) => {
    console.error(
      "[demo:gp] échec :",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
