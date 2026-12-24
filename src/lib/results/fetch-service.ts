import { and, asc, eq } from "drizzle-orm";

import { getDb } from "../db";
import {
  drivers,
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
import { resolveHistoricalSafetyCar } from "../openf1/history";
import { POLE_SESSION } from "../pole-lock";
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
import { sprintQualifyingFeed } from "./sprint-qualifying";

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
  /**
   * Result `driverId`s that have no matching `drivers.external_id` for the
   * season. They are logged loudly instead of being ignored: an unresolved id
   * makes a podium position disappear from the calendar and the scoring.
   */
  unknownDrivers?: string[];
};

/**
 * Fetches one session's official result, stores it, recalculates scores when
 * the hash changes, and applies the 24 h stable-hash FINAL rule (§2.5).
 */
export async function processSessionResults(
  sessionId: string,
  options: { force?: boolean; allowFinal?: boolean } = {},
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
      extraSessionsJson: grandsPrix.extraSessionsJson,
      round: grandsPrix.round,
      seasonId: grandsPrix.seasonId,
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
  // the admin "Rouvrir et recalculer" action; the explicit full resync
  // (`allowFinal`) may re-read a FINAL result without reopening it.
  if (row.status === "FINAL" && !options.allowFinal) {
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

  const seasonDrivers = await db
    .select({
      externalId: drivers.externalId,
      code: drivers.code,
      number: drivers.number,
      isActive: drivers.isActive,
    })
    .from(drivers)
    .where(eq(drivers.seasonId, row.seasonId));

  let feed;
  try {
    if (row.type === "SPRINT_QUALIFYING") {
      feed = sprintQualifyingFeed(row.extraSessionsJson, seasonDrivers);
      if (!feed) return { status: "NO_RESULT", sessionId };
    } else if (row.type === "QUALIFYING") {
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

  // Never ignore an unknown `driverId`: a mismatch (e.g. legacy
  // `verstappen` vs canonical `max_verstappen`) silently drops the driver
  // from the podium and from scoring.
  const knownDriverIds = new Set(
    seasonDrivers.map((driver) => driver.externalId),
  );
  const unknownDrivers = [
    ...new Set(
      feed.rows
        .map((entry) => entry.driverExternalId)
        .filter((driverId) => !knownDriverIds.has(driverId)),
    ),
  ];
  if (unknownDrivers.length > 0) {
    console.warn(
      `[results] ALERT unknown driver id(s) in ${row.seasonYear} R${row.round} ${row.type} ` +
        `(session ${sessionId}) — no drivers.external_id match for: ${unknownDrivers.join(", ")}. ` +
        "Run the admin “Re-synchroniser les pilotes & re-parser les résultats” action.",
    );
  }

  let pole: string | null = null;

  const poleSession = POLE_SESSION[row.type];
  if (poleSession) {
    const [qualifying] = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(
        and(
          eq(sessions.grandPrixId, row.grandPrixId),
          eq(sessions.type, poleSession),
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

  // V2 Lot A §2.2 — Safety Car from OpenF1 historical data. A manual admin
  // value, or a value already resolved from OpenF1, is authoritative and is
  // carried over unchanged (historical events do not change).
  if (row.type === "RACE") {
    const previousEvents = latest?.payload.events ?? null;
    if (previousEvents) {
      payload.events = previousEvents;
    } else {
      const resolution = await resolveHistoricalSafetyCar({
        year: row.seasonYear,
        startsAtUtc: row.startsAtUtc,
      });
      if (resolution.status === "RESOLVED") {
        payload.events = {
          safetyCarDeployed: resolution.safetyCarDeployed,
          source: "OPENF1",
        };
      } else {
        console.warn(
          `[results] OpenF1 Safety Car unavailable for ${row.seasonYear} R${row.round} ` +
            `(session ${sessionId}, ${resolution.reason})` +
            (resolution.message ? `: ${resolution.message}` : "."),
        );
      }
    }
  }

  const hash = hashResultPayload(payload);
  const changed = !latest || latest.resultsHash !== hash;

  await storeSessionResult({
    sessionId,
    payload,
    source: row.type === "SPRINT_QUALIFYING" ? "OPENF1" : "JOLPICA",
    hash,
  });

  let scored: Awaited<ReturnType<typeof recalculateSessionScores>> | null =
    null;

  if (changed || row.status === "LOCKED" || options.allowFinal) {
    scored = await recalculateSessionScores(
      sessionId,
      options.allowFinal ? { allowFinal: true } : {},
    );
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
      unknownDrivers,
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
  if (newest && newest.source !== "MANUAL") {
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
    unknownDrivers,
  };
}
