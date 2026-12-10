import { and, asc, eq } from "drizzle-orm";

import { getDb } from "../db";
import {
  grandsPrix,
  seasons,
  sessionResults,
  sessions,
} from "../db/schema";
import { fetchJolpica } from "../jolpica/client";
import {
  normalizeQualifying,
  normalizeRace,
  normalizeSprint,
} from "../jolpica/normalize";
import {
  qualifyingResponseSchema,
  resultsResponseSchema,
  sprintResponseSchema,
} from "../jolpica/schemas";
import {
  getLatestStoredResult,
  recalculateSessionScores,
  storeSessionResult,
} from "./service";
import {
  buildFeedResultPayload,
  hashResultPayload,
} from "./types";
import { finalizeSession } from "./service";
import { shouldFinalize } from "./finalize-rule";

export type ProcessResultStatus =
  | "SCORED"
  | "UNCHANGED"
  | "FINALIZED"
  | "INCOMPLETE"
  | "FINAL_PROTECTED"
  | "SKIPPED_MANUAL"
  | "SKIPPED_NON_JOLPICA"
  | "NO_RESULT"
  | "SESSION_NOT_FOUND";

export type ProcessResultOutcome = {
  status: ProcessResultStatus;
  sessionId: string;
  message?: string;
  hash?: string;
};

/**
 * Fetches one session's official result, stores it, recalculates scores when
 * the hash changes, and applies the 24 h stable-hash FINAL rule (§2.5).
 */
export async function processSessionResults(
  sessionId: string,
  options: { force?: boolean } = {},
): Promise<ProcessResultOutcome> {
  const db = getDb();

  const [row] = await db
    .select({
      sessionId: sessions.id,
      type: sessions.type,
      status: sessions.status,
      endsAtUtc: sessions.endsAtUtc,
      startsAtUtc: sessions.startsAtUtc,
      lockAtUtc: sessions.lockAtUtc,
      grandPrixId: sessions.grandPrixId,
      grandPrixExternalId: grandsPrix.externalId,
      round: grandsPrix.round,
      seasonYear: seasons.year,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .innerJoin(seasons, eq(grandsPrix.seasonId, seasons.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);

  if (!row) {
    return { status: "SESSION_NOT_FOUND", sessionId };
  }

  // V1.5 §1.5 — a FINAL score is frozen. A late FIA change only goes through
  // the admin "Rouvrir et recalculer" action.
  if (row.status === "FINAL") {
    return {
      status: "FINAL_PROTECTED",
      sessionId,
      message: "Séance FINAL : utilisez « Rouvrir et recalculer ».",
    };
  }

  if (!row.grandPrixExternalId.startsWith("jolpica:")) {
    return {
      status: "SKIPPED_NON_JOLPICA",
      sessionId,
      message: "Seed/manual weekend: no Jolpica endpoint.",
    };
  }

  const latest = await getLatestStoredResult(sessionId);
  if (latest?.source === "MANUAL" && !options.force) {
    return {
      status: "SKIPPED_MANUAL",
      sessionId,
      message: "Latest result is a manual admin correction.",
    };
  }

  let feed;
  try {
    if (row.type === "QUALIFYING") {
      const data = await fetchJolpica(
        `${row.seasonYear}/${row.round}/qualifying.json`,
        qualifyingResponseSchema,
      );
      const race = data.MRData.RaceTable.Races[0];
      if (!race) return { status: "NO_RESULT", sessionId };
      feed = normalizeQualifying(race);
    } else if (row.type === "SPRINT") {
      const data = await fetchJolpica(
        `${row.seasonYear}/${row.round}/sprint.json`,
        sprintResponseSchema,
      );
      const race = data.MRData.RaceTable.Races[0];
      if (!race) return { status: "NO_RESULT", sessionId };
      feed = normalizeSprint(race);
    } else {
      const data = await fetchJolpica(
        `${row.seasonYear}/${row.round}/results.json`,
        resultsResponseSchema,
      );
      const race = data.MRData.RaceTable.Races[0];
      if (!race) return { status: "NO_RESULT", sessionId };
      feed = normalizeRace(race);
    }
  } catch (error) {
    return {
      status: "NO_RESULT",
      sessionId,
      message: error instanceof Error ? error.message : "Jolpica fetch failed.",
    };
  }

  let pole: string | null = null;

  if (row.type === "RACE") {
    const [qualifying] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          eq(sessions.grandPrixId, row.grandPrixId),
          eq(sessions.type, "QUALIFYING"),
        ),
      )
      .limit(1);

    if (qualifying) {
      const qualifyingResult = await getLatestStoredResult(qualifying.id);
      pole =
        qualifyingResult?.payload.poleDriverExternalId ??
        qualifyingResult?.payload.rows.find(
          (entry) => entry.position === 1,
        )?.driverExternalId ??
        null;
    }
  }

  const payload = buildFeedResultPayload(row.type, feed, pole);
  const hash = hashResultPayload(payload);
  const changed = !latest || latest.resultsHash !== hash;

  await storeSessionResult({
    sessionId,
    payload,
    source: "JOLPICA",
    hash,
  });

  let scored: Awaited<ReturnType<typeof recalculateSessionScores>> | null =
    null;

  if (changed || row.status === "LOCKED") {
    scored = await recalculateSessionScores(sessionId);
  }

  await db
    .update(sessions)
    .set({ resultsFetchedAt: new Date() })
    .where(eq(sessions.id, sessionId));

  if (scored && !scored.ok && scored.reason === "INCOMPLETE") {
    return {
      status: "INCOMPLETE",
      sessionId,
      hash,
      message: "Pole/meilleur tour/odds missing: scores left pending.",
    };
  }

  // FINAL only when the session is old enough and the latest hash has been
  // stable for 24 h as well (conservative reading of §2.5).
  const history = await db
    .select({
      hash: sessionResults.resultsHash,
      source: sessionResults.source,
      fetchedAt: sessionResults.fetchedAt,
    })
    .from(sessionResults)
    .where(eq(sessionResults.sessionId, sessionId))
    .orderBy(asc(sessionResults.fetchedAt));

  const newest = history[history.length - 1];
  if (newest?.source === "JOLPICA") {
    let stableSince = newest.fetchedAt;
    for (let index = history.length - 1; index >= 0; index -= 1) {
      const entry = history[index]!;
      if (entry.hash !== newest.hash) break;
      stableSince = entry.fetchedAt;
    }

    const now = new Date();
    if (shouldFinalize({ endsAtUtc: row.endsAtUtc, stableSince, now })) {
      const finalized = await finalizeSession(sessionId);
      if (finalized) {
        return { status: "FINALIZED", sessionId, hash };
      }
    }
  }

  return {
    status: changed ? "SCORED" : "UNCHANGED",
    sessionId,
    hash,
  };
}
