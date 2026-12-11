import { asc, eq } from "drizzle-orm";

import { getDb } from "../db";
import { grandsPrix, seasons } from "../db/schema";
import { parseExtraSessionsJson } from "../practice-types";
import { syncGrandPrixPractice } from "../sync/practice-sync";

/**
 * Keeps practice/shootout classifications fresh: only Grands Prix whose
 * sessions ended in the last `RECENT_WINDOW_MS` and still have no stored
 * result are queried on OpenF1. Older rounds are expected to be backfilled
 * with `npm run db:practice`.
 */

const RECENT_WINDOW_MS = 36 * 60 * 60 * 1000;

export type PracticeJobResult = {
  candidates: number;
  synced: number;
  warnings: string[];
};

export async function runPracticeJob(
  now: Date = new Date(),
): Promise<PracticeJobResult> {
  const db = getDb();
  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  if (!season) return { candidates: 0, synced: 0, warnings: [] };

  const rows = await db
    .select({
      id: grandsPrix.id,
      round: grandsPrix.round,
      extraSessionsJson: grandsPrix.extraSessionsJson,
    })
    .from(grandsPrix)
    .where(eq(grandsPrix.seasonId, season.id))
    .orderBy(asc(grandsPrix.round));

  const windowStart = now.getTime() - RECENT_WINDOW_MS;
  const candidates = rows.filter((row) =>
    parseExtraSessionsJson(row.extraSessionsJson).some((session) => {
      if (session.result) return false;
      const end = new Date(session.endsAtUtc).getTime();
      return end >= windowStart && end <= now.getTime();
    }),
  );

  const warnings: string[] = [];
  let synced = 0;

  for (const row of candidates) {
    const result = await syncGrandPrixPractice(row.id, { now });
    if (!result) continue;
    if (result.sessions.some((session) => session.status === "SYNCED")) {
      synced += 1;
    }
    warnings.push(...result.warnings);
  }

  return { candidates: candidates.length, synced, warnings };
}
