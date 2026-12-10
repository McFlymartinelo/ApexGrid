import { and, asc, eq } from "drizzle-orm";

import { getDb } from "./db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  leagueMembers,
  leagues,
  predictions,
  seasonJokers,
  sessionScores,
  sessions,
  users,
} from "./db/schema";
import { SESSION_BETS, SESSION_LABELS, type BetKey } from "./domain";
import { JOKER_LABELS, type JokerType } from "./jokers";
import type { ScoreBreakdownLine } from "./scoring";

export const SHARE_CARD_FORMATS = ["portrait", "square"] as const;
export type ShareCardFormat = (typeof SHARE_CARD_FORMATS)[number];

export function parseShareCardFormat(
  value: string | null | undefined,
): ShareCardFormat {
  return value === "square" ? "square" : "portrait";
}

export function shareCardDimensions(format: ShareCardFormat): {
  width: number;
  height: number;
} {
  return format === "square"
    ? { width: 1080, height: 1080 }
    : { width: 1080, height: 1350 };
}

export type ShareCardPick = {
  bet: BetKey;
  label: string;
  driverCode: string;
  driverName: string;
  teamName: string;
  teamColorHex: string;
  odd: string;
  points: number | null;
};

export type ShareCardData = {
  displayName: string;
  leagueName: string | null;
  grandPrixName: string;
  country: string;
  round: number;
  sessionLabel: string;
  sessionStatus: string;
  total: number | null;
  scoreStatus: "PROVISIONAL" | "FINAL" | null;
  picks: ShareCardPick[];
  jokers: string[];
};

const SHORT_LABELS: Record<BetKey, string> = {
  p1: "P1",
  p2: "P2",
  p3: "P3",
  p4: "P4",
  p5: "P5",
  p6: "P6",
  p7: "P7",
  p8: "P8",
  p9: "P9",
  p10: "P10",
  pole: "POLE",
  fastest_lap: "MT",
  dnf: "DNF",
};

/** The share card keeps the podium + fact bets, not the whole top 10. */
const SHARE_CARD_BETS: readonly BetKey[] = [
  "p1",
  "p2",
  "p3",
  "pole",
  "fastest_lap",
  "dnf",
];

function oddForBet(
  odds: {
    podiumOdd: string;
    poleOdd: string;
    fastestLapOdd: string;
    dnfOdd: string;
  },
  bet: BetKey,
): string {
  switch (bet) {
    case "pole":
      return odds.poleOdd;
    case "fastest_lap":
      return odds.fastestLapOdd;
    case "dnf":
      return odds.dnfOdd;
    default:
      return odds.podiumOdd;
  }
}

function breakdownLines(value: unknown): ScoreBreakdownLine[] {
  if (!value || typeof value !== "object") return [];
  const lines = (value as { lines?: unknown }).lines;
  return Array.isArray(lines) ? (lines as ScoreBreakdownLine[]) : [];
}

/**
 * V1.5 §3.5 — loads everything the share card may display. The query is
 * scoped to the viewer's own prediction, so another user's grid can never be
 * rendered by this route.
 */
export async function getShareCardData(input: {
  viewerId: string;
  sessionId: string;
  leagueId?: string | null;
}): Promise<ShareCardData | null> {
  const db = getDb();

  const [row] = await db
    .select({
      sessionId: sessions.id,
      sessionType: sessions.type,
      sessionStatus: sessions.status,
      grandPrixId: grandsPrix.id,
      grandPrixName: grandsPrix.name,
      country: grandsPrix.country,
      round: grandsPrix.round,
      seasonId: grandsPrix.seasonId,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .where(eq(sessions.id, input.sessionId))
    .limit(1);

  if (!row) return null;

  const [prediction] = await db
    .select()
    .from(predictions)
    .where(
      and(
        eq(predictions.userId, input.viewerId),
        eq(predictions.sessionId, input.sessionId),
      ),
    )
    .limit(1);

  // Owner-only: no prediction means no card.
  if (!prediction) return null;

  const [user] = await db
    .select({ displayName: users.displayName })
    .from(users)
    .where(eq(users.id, input.viewerId))
    .limit(1);
  if (!user) return null;

  const driverRows = await db
    .select()
    .from(drivers)
    .where(eq(drivers.seasonId, row.seasonId));
  const driverById = new Map(driverRows.map((driver) => [driver.id, driver]));

  const oddsRows = await db
    .select()
    .from(driverOdds)
    .where(eq(driverOdds.sessionId, input.sessionId));
  const oddsByDriver = new Map(
    oddsRows.map((odds) => [odds.driverId, odds]),
  );

  const [scoreRow] = await db
    .select()
    .from(sessionScores)
    .where(
      and(
        eq(sessionScores.userId, input.viewerId),
        eq(sessionScores.sessionId, input.sessionId),
      ),
    )
    .limit(1);

  const lines = scoreRow ? breakdownLines(scoreRow.breakdownJson) : [];
  const pointsByBet = new Map(lines.map((line) => [line.bet, line.points]));

  const jokerRows = await db
    .select({ type: seasonJokers.type })
    .from(seasonJokers)
    .where(
      and(
        eq(seasonJokers.userId, input.viewerId),
        eq(seasonJokers.seasonId, row.seasonId),
        eq(seasonJokers.usedOnSessionId, input.sessionId),
      ),
    );

  let leagueName: string | null = null;
  if (input.leagueId) {
    const [league] = await db
      .select({ name: leagues.name })
      .from(leagues)
      .innerJoin(leagueMembers, eq(leagueMembers.leagueId, leagues.id))
      .where(
        and(
          eq(leagues.id, input.leagueId),
          eq(leagues.seasonId, row.seasonId),
          eq(leagueMembers.userId, input.viewerId),
        ),
      )
      .limit(1);
    leagueName = league?.name ?? null;
  } else {
    const [league] = await db
      .select({ name: leagues.name })
      .from(leagues)
      .innerJoin(leagueMembers, eq(leagueMembers.leagueId, leagues.id))
      .where(
        and(
          eq(leagues.seasonId, row.seasonId),
          eq(leagueMembers.userId, input.viewerId),
        ),
      )
      .orderBy(asc(leagues.name))
      .limit(1);
    leagueName = league?.name ?? null;
  }

  const picks: ShareCardPick[] = [];
  for (const bet of SHARE_CARD_BETS) {
    if (!SESSION_BETS[row.sessionType].includes(bet)) continue;

    const driverId = pickForBet(prediction, bet);
    if (!driverId) continue;

    const driver = driverById.get(driverId);
    const odds = oddsByDriver.get(driverId);
    if (!driver || !odds) continue;

    picks.push({
      bet,
      label: SHORT_LABELS[bet],
      driverCode: driver.code,
      driverName: driver.fullName,
      teamName: driver.teamName,
      teamColorHex: driver.teamColorHex,
      odd: oddForBet(odds, bet),
      points: pointsByBet.get(bet) ?? null,
    });
  }

  const scoreStatus =
    scoreRow?.status === "FINAL"
      ? "FINAL"
      : scoreRow
        ? "PROVISIONAL"
        : null;

  return {
    displayName: user.displayName,
    leagueName,
    grandPrixName: row.grandPrixName,
    country: row.country,
    round: row.round,
    sessionLabel: SESSION_LABELS[row.sessionType],
    sessionStatus: row.sessionStatus,
    total: scoreRow?.pointsAwarded ?? null,
    scoreStatus,
    picks,
    jokers: jokerRows.map((joker) => JOKER_LABELS[joker.type as JokerType]),
  };
}

function pickForBet(
  prediction: typeof predictions.$inferSelect,
  bet: BetKey,
): string | null {
  switch (bet) {
    case "p1":
      return prediction.p1DriverId;
    case "p2":
      return prediction.p2DriverId;
    case "p3":
      return prediction.p3DriverId;
    case "p4":
      return prediction.p4DriverId;
    case "p5":
      return prediction.p5DriverId;
    case "p6":
      return prediction.p6DriverId;
    case "p7":
      return prediction.p7DriverId;
    case "p8":
      return prediction.p8DriverId;
    case "p9":
      return prediction.p9DriverId;
    case "p10":
      return prediction.p10DriverId;
    case "pole":
      return prediction.poleDriverId;
    case "fastest_lap":
      return prediction.fastestLapDriverId;
    case "dnf":
      return prediction.dnfDriverId;
  }
}
