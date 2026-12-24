import { createHash } from "node:crypto";

import { asc, eq, sql } from "drizzle-orm";

import { getDb } from "./db";
import { grandsPrix, liveState, seasons, sessions } from "./db/schema";
import type { SessionStatus } from "./domain";
import { arePredictionsRevealed, getEffectiveStatus } from "./session-status";

export type SessionVersionRow = {
  id: string;
  status: SessionStatus;
  startsAtUtc: Date;
  endsAtUtc: Date;
  lockAtUtc: Date;
  revealAtUtc: Date;
  openf1SessionKey: number | null;
  /** True once the first live snapshot has arrived. */
  hasLiveState: boolean;
  oddsPublishedAt: Date | null;
  resultsFetchedAt: Date | null;
  /** Hash of the practice and sprint qualifying results of the weekend. */
  extraSessions: string | null;
};

/**
 * Short fingerprint of everything that changes on screen without the player
 * acting: statuses (stored or reached by the clock), schedule, odds, reveal
 * and results. Open pages compare it to know when to refresh.
 */
export function buildSeasonVersion(
  rows: readonly SessionVersionRow[],
  now: Date,
): string {
  const state = rows.map((row) => [
    row.id,
    getEffectiveStatus(
      { ...row, liveEnabled: row.openf1SessionKey !== null },
      now,
    ),
    arePredictionsRevealed(row, now),
    row.startsAtUtc.getTime(),
    row.lockAtUtc.getTime(),
    row.oddsPublishedAt?.getTime() ?? null,
    row.resultsFetchedAt?.getTime() ?? null,
    row.hasLiveState,
    row.extraSessions,
  ]);
  return createHash("sha1")
    .update(JSON.stringify(state))
    .digest("hex")
    .slice(0, 16);
}

/** Read it before the data it covers, so that a late change is never missed. */
export async function getSeasonVersion(
  seasonYear: number,
  now: Date = new Date(),
): Promise<string> {
  const rows = await getDb()
    .select({
      id: sessions.id,
      status: sessions.status,
      startsAtUtc: sessions.startsAtUtc,
      endsAtUtc: sessions.endsAtUtc,
      lockAtUtc: sessions.lockAtUtc,
      revealAtUtc: sessions.revealAtUtc,
      openf1SessionKey: sessions.openf1SessionKey,
      hasLiveState: sql<boolean>`${liveState.sessionId} is not null`,
      oddsPublishedAt: sessions.oddsPublishedAt,
      resultsFetchedAt: sessions.resultsFetchedAt,
      extraSessions: sql<
        string | null
      >`md5(${grandsPrix.extraSessionsJson}::text)`,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .innerJoin(seasons, eq(seasons.id, grandsPrix.seasonId))
    .leftJoin(liveState, eq(liveState.sessionId, sessions.id))
    .where(eq(seasons.year, seasonYear))
    .orderBy(asc(sessions.id));
  return buildSeasonVersion(rows, now);
}
