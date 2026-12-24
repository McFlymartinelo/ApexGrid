import { and, asc, eq, like } from "drizzle-orm";

import { getDb } from "../db";
import { grandsPrix, seasons } from "../db/schema";
import { needsPracticeSync, parseExtraSessionsJson } from "../practice-types";
import { syncGrandPrixPractice } from "../sync/practice-sync";

/**
 * Keeps practice/shootout classifications fresh. Every run catches up a few
 * Grands Prix whose sessions have ended but still have no stored result,
 * newest first, so a fresh production database fills itself progressively.
 */

/** Bounded so a run never hammers OpenF1 (≈40 s per GP at 2.2 s/request). */
const DEFAULT_BACKLOG_LIMIT = 2;

export type PracticeJobResult = {
  candidates: number;
  synced: number;
  warnings: string[];
};

export async function runPracticeJob(
  now: Date = new Date(),
  options: { backlogLimit?: number } = {},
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
    .where(
      and(
        eq(grandsPrix.seasonId, season.id),
        // Demo weekends have no OpenF1 session of their own.
        like(grandsPrix.externalId, "jolpica:%"),
      ),
    )
    .orderBy(asc(grandsPrix.round));

  const limit = Math.max(1, options.backlogLimit ?? DEFAULT_BACKLOG_LIMIT);
  const candidates = rows
    .filter((row) =>
      parseExtraSessionsJson(row.extraSessionsJson).some(
        (session) => needsPracticeSync(session, now),
      ),
    )
    // Newest weekend first: the page users open right after a race is R23.
    .sort((a, b) => b.round - a.round)
    .slice(0, limit);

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
