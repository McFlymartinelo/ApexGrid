import { and, asc, desc, eq, inArray } from "drizzle-orm";

import type { Database } from "./db";
import {
  drivers,
  grandsPrix,
  sessionResults,
  sessionScores,
  sessions,
} from "./db/schema";
import { SESSION_LABELS } from "./domain";
import {
  buildLeagueRace,
  type LeagueRace,
  type LeagueRaceMember,
} from "./league-race";
import { parseStoredResultPayload } from "./results/types";
import type { SessionScoreBreakdown } from "./scoring";
import { arePredictionsRevealed } from "./session-status";
import { buildWeekendOfficialResultView } from "./weekend";

/**
 * Race between the members of a league on one scored session. The caller has
 * already checked that the viewer belongs to the league.
 */
export async function loadLeagueRace(
  db: Database,
  input: {
    leagueId: string;
    sessionId: string;
    seasonId: string;
    seasonYear: number;
    members: readonly LeagueRaceMember[];
    now: Date;
  },
): Promise<LeagueRace | null> {
  const [[session], [resultRow], scoreRows, driverRows] = await Promise.all([
    db
      .select({
        type: sessions.type,
        revealAtUtc: sessions.revealAtUtc,
        grandPrixName: grandsPrix.name,
      })
      .from(sessions)
      .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
      .where(eq(sessions.id, input.sessionId))
      .limit(1),
    db
      .select({ payload: sessionResults.payloadJson })
      .from(sessionResults)
      .where(eq(sessionResults.sessionId, input.sessionId))
      .orderBy(desc(sessionResults.fetchedAt))
      .limit(1),
    db
      .select({
        userId: sessionScores.userId,
        total: sessionScores.pointsAwarded,
        breakdown: sessionScores.breakdownJson,
      })
      .from(sessionScores)
      .where(
        and(
          eq(sessionScores.sessionId, input.sessionId),
          inArray(
            sessionScores.userId,
            input.members.map((member) => member.userId),
          ),
        ),
      ),
    db
      .select()
      .from(drivers)
      .where(eq(drivers.seasonId, input.seasonId))
      .orderBy(asc(drivers.fullName)),
  ]);

  // Scores name the picks of other members: same rule as their grids.
  if (!session || !arePredictionsRevealed(session, input.now)) return null;
  const payload = parseStoredResultPayload(resultRow?.payload);
  if (!payload) return null;

  const scores = scoreRows.map((row) => {
    const breakdown = row.breakdown as Partial<SessionScoreBreakdown> | null;
    return {
      userId: row.userId,
      total: row.total,
      complete: breakdown?.complete ?? true,
      lines: Array.isArray(breakdown?.lines) ? breakdown.lines : [],
    };
  });
  if (scores.some((score) => !score.complete)) return null;

  return buildLeagueRace({
    leagueId: input.leagueId,
    sessionId: input.sessionId,
    sessionType: session.type,
    title: `${session.grandPrixName}, ${SESSION_LABELS[session.type]}`,
    members: input.members,
    scores,
    result: buildWeekendOfficialResultView(
      payload,
      new Map(driverRows.map((driver) => [driver.externalId, driver])),
    ),
    drivers: driverRows,
    seasonYear: input.seasonYear,
  });
}
