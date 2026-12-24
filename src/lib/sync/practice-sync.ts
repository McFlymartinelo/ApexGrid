import { and, asc, eq, inArray } from "drizzle-orm";

import { getDb } from "../db";
import { grandsPrix, seasons } from "../db/schema";
import type { ExtraSessionType } from "../domain";
import { getOpenF1Client, type OpenF1Client } from "../openf1/client";
import {
  loadOpenF1Sessions,
  type OpenF1RaceSession,
} from "../openf1/history";
import { resolvePracticeResult } from "../openf1/practice";
import {
  needsPracticeSync,
  parseExtraSessionsJson,
  type ExtraSessionJson,
} from "../practice-types";

/**
 * Snapshot sync for practice/shootout classifications. OpenF1 is a historical
 * API with a low rate limit, so results are stored once on
 * `grands_prix.extra_sessions_json` and the weekend page reads them from the
 * database. Re-run with `force` after a session to refresh.
 */

export type PracticeSessionSyncStatus =
  | "SYNCED"
  | "SKIPPED_NOT_RUN"
  | "SKIPPED_CACHED"
  | "UNAVAILABLE";

export type PracticeSyncResult = {
  grandPrixId: string;
  round: number;
  year: number;
  sessions: {
    type: ExtraSessionType;
    status: PracticeSessionSyncStatus;
    sessionKey?: number;
    rows?: number;
    reason?: string;
  }[];
  warnings: string[];
};

function sessionEnd(session: ExtraSessionJson): Date {
  return new Date(session.endsAtUtc);
}

async function syncOneGrandPrix(
  input: {
    grandPrixId: string;
    round: number;
    year: number;
    extraSessionsJson: unknown;
    now: Date;
    force: boolean;
  },
  client: OpenF1Client,
): Promise<PracticeSyncResult> {
  const sessions = parseExtraSessionsJson(input.extraSessionsJson);
  const result: PracticeSyncResult = {
    grandPrixId: input.grandPrixId,
    round: input.round,
    year: input.year,
    sessions: [],
    warnings: [],
  };

  let changed = false;
  let openf1Sessions: OpenF1RaceSession[] | null = null;

  for (const session of sessions) {
    if (sessionEnd(session).getTime() > input.now.getTime()) {
      result.sessions.push({ type: session.type, status: "SKIPPED_NOT_RUN" });
      continue;
    }
    if (
      session.result &&
      !input.force &&
      !needsPracticeSync(session, input.now)
    ) {
      result.sessions.push({
        type: session.type,
        status: "SKIPPED_CACHED",
        sessionKey: session.result.sessionKey,
        rows: session.result.rows.length,
      });
      continue;
    }

    const { loadOpenF1Sessions } = await import("../openf1/history");
    openf1Sessions ??= await loadOpenF1Sessions(input.year, client);

    const resolution = await resolvePracticeResult(
      {
        year: input.year,
        type: session.type,
        startsAtUtc: new Date(session.startsAtUtc),
        sessions: openf1Sessions,
      },
      client,
    );

    if (resolution.status === "RESOLVED") {
      session.result = resolution.result;
      changed = true;
      result.sessions.push({
        type: session.type,
        status: "SYNCED",
        sessionKey: resolution.sessionKey,
        rows: resolution.result.rows.length,
      });
    } else {
      result.sessions.push({
        type: session.type,
        status: "UNAVAILABLE",
        reason: resolution.reason === "FETCH_FAILED"
          ? (resolution.message ?? resolution.reason)
          : resolution.reason,
      });
      if (resolution.reason === "FETCH_FAILED" && resolution.message) {
        result.warnings.push(
          `${session.type}: ${resolution.message}`,
        );
      }
    }
  }

  if (changed) {
    await getDb()
      .update(grandsPrix)
      .set({ extraSessionsJson: sessions })
      .where(eq(grandsPrix.id, input.grandPrixId));
  }

  return result;
}

/** Syncs the practices of one Grand Prix (by internal id). */
export async function syncGrandPrixPractice(
  grandPrixId: string,
  options: { now?: Date; force?: boolean } = {},
  client: OpenF1Client = getOpenF1Client(),
): Promise<PracticeSyncResult | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: grandsPrix.id,
      round: grandsPrix.round,
      extraSessionsJson: grandsPrix.extraSessionsJson,
      year: seasons.year,
    })
    .from(grandsPrix)
    .innerJoin(seasons, eq(seasons.id, grandsPrix.seasonId))
    .where(eq(grandsPrix.id, grandPrixId))
    .limit(1);

  if (!row) return null;

  return syncOneGrandPrix(
    {
      grandPrixId: row.id,
      round: row.round,
      year: row.year,
      extraSessionsJson: row.extraSessionsJson,
      now: options.now ?? new Date(),
      force: options.force ?? false,
    },
    client,
  );
}

/** Syncs every Grand Prix of a season that has un-synced practices. */
export async function syncSeasonPractice(
  year: number,
  options: { now?: Date; force?: boolean; rounds?: number[] } = {},
  client: OpenF1Client = getOpenF1Client(),
): Promise<PracticeSyncResult[]> {
  const db = getDb();
  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.year, year))
    .limit(1);
  if (!season) return [];

  const rows = await db
    .select({
      id: grandsPrix.id,
      round: grandsPrix.round,
      extraSessionsJson: grandsPrix.extraSessionsJson,
    })
    .from(grandsPrix)
    .where(
      options.rounds && options.rounds.length > 0
        ? and(
            eq(grandsPrix.seasonId, season.id),
            inArray(grandsPrix.round, options.rounds),
          )
        : eq(grandsPrix.seasonId, season.id),
    )
    .orderBy(asc(grandsPrix.round));

  const results: PracticeSyncResult[] = [];
  for (const row of rows) {
    results.push(
      await syncOneGrandPrix(
        {
          grandPrixId: row.id,
          round: row.round,
          year,
          extraSessionsJson: row.extraSessionsJson,
          now: options.now ?? new Date(),
          force: options.force ?? false,
        },
        client,
      ),
    );
  }
  return results;
}
