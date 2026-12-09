import { desc, eq } from "drizzle-orm";

import { buildOfficialSessionResult } from "../classification";
import { getDb } from "../db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  predictions,
  sessionResults,
  sessionScores,
  sessions,
} from "../db/schema";
import { scorePrediction, type DriverOdds } from "../scoring";
import {
  hashResultPayload,
  parseStoredResultPayload,
  type StoredResult,
  type StoredResultPayload,
} from "./types";

type Db = ReturnType<typeof getDb>;

export type RecalcReason =
  | "NO_RESULT"
  | "INVALID_RESULT"
  | "INCOMPLETE"
  | "SESSION_FINAL"
  | "SESSION_NOT_FOUND";

export type RecalcResult =
  | {
      ok: true;
      scored: number;
      complete: boolean;
      unknownStatuses: string[];
    }
  | { ok: false; reason: RecalcReason; message?: string };

export type LatestStoredResult = StoredResult;

export async function getLatestStoredResult(
  sessionId: string,
): Promise<LatestStoredResult | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(sessionResults)
    .where(eq(sessionResults.sessionId, sessionId))
    .orderBy(desc(sessionResults.fetchedAt))
    .limit(1);

  if (!row) return null;
  const payload = parseStoredResultPayload(row.payloadJson);
  if (!payload) return null;

  return {
    id: row.id,
    sessionId: row.sessionId,
    payload,
    resultsHash: row.resultsHash,
    source: row.source,
    fetchedAt: row.fetchedAt,
  };
}

export async function storeSessionResult(input: {
  sessionId: string;
  payload: StoredResultPayload;
  source: "JOLPICA" | "MANUAL";
  hash?: string;
}): Promise<StoredResult> {
  const db = getDb();
  const hash = input.hash ?? hashResultPayload(input.payload);
  const [row] = await db
    .insert(sessionResults)
    .values({
      sessionId: input.sessionId,
      payloadJson: input.payload,
      resultsHash: hash,
      source: input.source,
      fetchedAt: new Date(),
    })
    .returning();

  if (!row) throw new Error("Result insert returned no row.");

  return {
    id: row.id,
    sessionId: row.sessionId,
    payload: input.payload,
    resultsHash: row.resultsHash,
    source: row.source,
    fetchedAt: row.fetchedAt,
  };
}

/**
 * Scores every prediction of the session against the latest stored result.
 * Runs in a transaction and locks the session row. Incomplete results never
 * overwrite existing scores; the session stays PROVISIONAL until the admin
 * supplies the missing data (e.g. the sprint shootout pole).
 */
export async function recalculateSessionScores(
  sessionId: string,
  options: { allowFinal?: boolean } = {},
): Promise<RecalcResult> {
  const db = getDb();

  return db.transaction(async (tx): Promise<RecalcResult> => {
    // The transaction object exposes the same query builder API.
    const executor = tx as unknown as Db;

    const [session] = await executor
      .select()
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .for("update");

    if (!session) return { ok: false, reason: "SESSION_NOT_FOUND" };
    if (session.status === "FINAL" && !options.allowFinal) {
      return { ok: false, reason: "SESSION_FINAL" };
    }

    const [resultRow] = await executor
      .select()
      .from(sessionResults)
      .where(eq(sessionResults.sessionId, sessionId))
      .orderBy(desc(sessionResults.fetchedAt))
      .limit(1);

    const payload = resultRow
      ? parseStoredResultPayload(resultRow.payloadJson)
      : null;
    if (!payload) return { ok: false, reason: "NO_RESULT" };
    if (payload.sessionType !== session.type) {
      return {
        ok: false,
        reason: "INVALID_RESULT",
        message: "Stored result session type does not match the session.",
      };
    }

    const [grandPrix] = await executor
      .select({ seasonId: grandsPrix.seasonId })
      .from(grandsPrix)
      .where(eq(grandsPrix.id, session.grandPrixId))
      .limit(1);
    if (!grandPrix) return { ok: false, reason: "SESSION_NOT_FOUND" };

    const driverRows = await executor
      .select({ id: drivers.id, externalId: drivers.externalId })
      .from(drivers)
      .where(eq(drivers.seasonId, grandPrix.seasonId));

    const externalById = new Map(
      driverRows.map((driver) => [driver.id, driver.externalId]),
    );

    const oddsRows = await executor
      .select()
      .from(driverOdds)
      .where(eq(driverOdds.sessionId, sessionId));

    const odds: DriverOdds[] = [];
    for (const row of oddsRows) {
      const externalId = externalById.get(row.driverId);
      if (!externalId) continue;
      odds.push({
        driverExternalId: externalId,
        podiumOdd: row.podiumOdd,
        poleOdd: row.poleOdd,
        fastestLapOdd: row.fastestLapOdd,
        dnfOdd: row.dnfOdd,
      });
    }

    const official = buildOfficialSessionResult({
      sessionType: session.type,
      rows: payload.rows,
      poleDriverExternalId: payload.poleDriverExternalId,
      fastestLapDataAvailable: payload.fastestLapDataAvailable,
    });

    const predictionRows = await executor
      .select()
      .from(predictions)
      .where(eq(predictions.sessionId, sessionId));

    const external = (driverId: string | null): string | null =>
      driverId ? (externalById.get(driverId) ?? null) : null;

    const scored = predictionRows.map((prediction) => {
      const breakdown = scorePrediction({
        sessionType: session.type,
        picks: {
          p1: external(prediction.p1DriverId),
          p2: external(prediction.p2DriverId),
          p3: external(prediction.p3DriverId),
          pole: external(prediction.poleDriverId),
          fastest_lap: external(prediction.fastestLapDriverId),
          dnf: external(prediction.dnfDriverId),
        },
        odds,
        result: official,
      });
      return { userId: prediction.userId, breakdown };
    });

    const complete = scored.every((entry) => entry.breakdown.complete);

    if (!complete) {
      if (session.status !== "FINAL") {
        await executor
          .update(sessions)
          .set({ status: "PROVISIONAL", resultsFetchedAt: new Date() })
          .where(eq(sessions.id, sessionId));
      }
      return { ok: false, reason: "INCOMPLETE" };
    }

    const scoreStatus =
      session.status === "FINAL" && options.allowFinal
        ? "FINAL"
        : "PROVISIONAL";
    const now = new Date();

    for (const entry of scored) {
      await executor
        .insert(sessionScores)
        .values({
          userId: entry.userId,
          sessionId,
          pointsAwarded: entry.breakdown.total,
          breakdownJson: entry.breakdown,
          status: scoreStatus,
          calculatedAtUtc: now,
        })
        .onConflictDoUpdate({
          target: [sessionScores.userId, sessionScores.sessionId],
          set: {
            pointsAwarded: entry.breakdown.total,
            breakdownJson: entry.breakdown,
            status: scoreStatus,
            calculatedAtUtc: now,
          },
        });
    }

    if (session.status !== "FINAL") {
      await executor
        .update(sessions)
        .set({ status: "PROVISIONAL", resultsFetchedAt: now })
        .where(eq(sessions.id, sessionId));
    } else {
      await executor
        .update(sessions)
        .set({ resultsFetchedAt: now })
        .where(eq(sessions.id, sessionId));
    }

    return {
      ok: true,
      scored: scored.length,
      complete,
      unknownStatuses: [...official.unknownStatuses],
    };
  });
}

export async function finalizeSession(sessionId: string): Promise<boolean> {
  const db = getDb();
  return db.transaction(async (tx) => {
    const [session] = await tx
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .for("update");
    if (!session) return false;

    await tx
      .update(sessions)
      .set({ status: "FINAL" })
      .where(eq(sessions.id, sessionId));

    await tx
      .update(sessionScores)
      .set({ status: "FINAL" })
      .where(eq(sessionScores.sessionId, sessionId));

    return true;
  });
}
