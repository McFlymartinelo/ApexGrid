import { and, asc, eq, inArray, lt } from "drizzle-orm";

import { getDb } from "./db";
import {
  grandsPrix,
  sessionResults,
  sessionScores,
  sessions,
} from "./db/schema";
import {
  applyRaceToStreak,
  raceSignalFromScore,
} from "./streak";
import type { ScoreBreakdownLine } from "./scoring";

type Db = ReturnType<typeof getDb>;

function breakdownLines(value: unknown): ScoreBreakdownLine[] {
  if (!value || typeof value !== "object") return [];
  const lines = (value as { lines?: unknown }).lines;
  return Array.isArray(lines) ? (lines as ScoreBreakdownLine[]) : [];
}

/**
 * V1.5 §1.4 — streak before a race, rebuilt from the player's last known
 * scores in round order. A race with no result yet (cancelled GP) is ignored;
 * a race with a result but no score resets the streak (no grid).
 *
 * Exported so the read-only UI and the recalculation worker share exactly the
 * same rule.
 */
export async function computeStreakBefore(
  executor: Db,
  userId: string,
  seasonId: string,
  currentRound: number,
): Promise<number> {
  const previousRaces = await executor
    .select({ id: sessions.id, status: sessions.status })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(
      and(
        eq(grandsPrix.seasonId, seasonId),
        eq(sessions.type, "RACE"),
        lt(grandsPrix.round, currentRound),
      ),
    )
    .orderBy(asc(grandsPrix.round));

  if (previousRaces.length === 0) return 0;

  const ids = previousRaces.map((race) => race.id);
  const scoreRows = await executor
    .select({
      sessionId: sessionScores.sessionId,
      breakdownJson: sessionScores.breakdownJson,
    })
    .from(sessionScores)
    .where(
      and(
        eq(sessionScores.userId, userId),
        inArray(sessionScores.sessionId, ids),
      ),
    );
  const scoreBySession = new Map(
    scoreRows.map((row) => [row.sessionId, row]),
  );

  const resultRows = await executor
    .select({ sessionId: sessionResults.sessionId })
    .from(sessionResults)
    .where(inArray(sessionResults.sessionId, ids));
  const racedSessions = new Set(resultRows.map((row) => row.sessionId));

  let streak = 0;
  for (const race of previousRaces) {
    const score = scoreBySession.get(race.id);
    const hasResult =
      racedSessions.has(race.id) ||
      race.status === "PROVISIONAL" ||
      race.status === "FINAL";

    // Not raced (cancelled GP or still unavailable): ignore, never reset.
    if (!score && !hasResult) continue;

    streak = applyRaceToStreak(
      streak,
      raceSignalFromScore(
        score ? { lines: breakdownLines(score.breakdownJson) } : null,
      ),
    );
  }

  return streak;
}
