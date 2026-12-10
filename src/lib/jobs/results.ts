import { and, inArray, lte, sql } from "drizzle-orm";

import { getDb } from "../db";
import { sessions } from "../db/schema";
import { processSessionResults } from "../results/fetch-service";

export type ResultsJobResult = {
  processed: number;
  scored: number;
  finalized: number;
  incomplete: number;
  unchanged: number;
  skipped: number;
};

/**
 * §6 — every 15 minutes on session days: fetch results for LOCKED/PROVISIONAL
 * sessions whose end has passed, recalculate on hash change, apply FINAL.
 */
export async function runResultsJob(
  now: Date = new Date(),
): Promise<ResultsJobResult> {
  const db = getDb();
  const rows = await db
    .select({ id: sessions.id, type: sessions.type, status: sessions.status })
    .from(sessions)
    .where(
      and(
        // A live session is taken over by Jolpica once its scheduled end has
        // passed; the live worker never writes the official scores.
        inArray(sessions.status, ["LOCKED", "LIVE", "PROVISIONAL"]),
        lte(sessions.endsAtUtc, now),
      ),
    )
    // Least-recently refreshed first (NULL = never), so a backfill or a busy
    // weekend always progresses instead of re-reading the same 20 sessions.
    .orderBy(
      sql`${sessions.resultsFetchedAt} asc nulls first`,
      sql`${sessions.endsAtUtc} asc`,
    )
    .limit(20);

  const summary: ResultsJobResult = {
    processed: 0,
    scored: 0,
    finalized: 0,
    incomplete: 0,
    unchanged: 0,
    skipped: 0,
  };

  for (const session of rows) {
    const outcome = await processSessionResults(session.id);
    summary.processed += 1;

    switch (outcome.status) {
      case "SCORED":
        summary.scored += 1;
        break;
      case "FINALIZED":
        summary.finalized += 1;
        break;
      case "INCOMPLETE":
        summary.incomplete += 1;
        break;
      case "UNCHANGED":
        summary.unchanged += 1;
        break;
      default:
        summary.skipped += 1;
        break;
    }

    if (
      outcome.status === "NO_RESULT" &&
      outcome.message !== undefined
    ) {
      console.warn(
        `[worker] results ${session.type} ${session.id}: ${outcome.message}`,
      );
    }
  }

  return summary;
}
