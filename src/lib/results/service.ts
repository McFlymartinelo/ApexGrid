import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";

import { recalculateLeagueAwards } from "../badges-service";
import {
  buildOfficialSessionResult,
  type OfficialSessionResult,
} from "../classification";
import { getDb } from "../db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  notificationLog,
  paddockDuels,
  paddockPicks,
  predictions,
  scoreAdjustments,
  seasonJokers,
  sessionResults,
  sessionScores,
  sessions,
} from "../db/schema";
import { isQualifyingSession, type SessionType } from "../domain";
import {
  buildPaddockSessionContext,
  paddockScoringInputForUser,
  type PaddockSessionContext,
} from "../paddock-context";
import {
  sendScoreChangeNotifications,
  type ScoreChangeNotification,
} from "../notifications/score-change";
import { getVapidConfig } from "../push/service";
import {
  scorePrediction,
  type DriverOdds,
  type LateSwapApplied,
  type ScoreBreakdownLine,
  type ScoringJokers,
} from "../scoring";
import { countExactPodiumPositions } from "../streak";
import { computeStreakBefore } from "../streak-service";
import {
  diffSessionScores,
  groupAdjustmentsByUser,
  type ScoreAdjustmentDraft,
  type ScoreAdjustmentReason,
} from "./adjustments";
import {
  hashResultPayload,
  parseStoredResultPayload,
  type ResultSource,
  type StoredResult,
  type StoredResultPayload,
} from "./types";

type Db = ReturnType<typeof getDb>;
type PredictionRow = typeof predictions.$inferSelect;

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
      adjustments: number;
      notified: number;
    }
  | { ok: false; reason: RecalcReason; message?: string };

export type RecalcOptions = {
  /** Admin correction on a FINAL session. Refused by default (§1.5). */
  allowFinal?: boolean;
  /** Admin "Rouvrir et recalculer": the session leaves FINAL. */
  reopenFinal?: boolean;
  reason?: ScoreAdjustmentReason;
};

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
  source: ResultSource;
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

/* -------------------------------------------------------------------------- */
/* V1.5 helpers                                                               */
/* -------------------------------------------------------------------------- */

export type UserJokerContext = {
  jokers: ScoringJokers;
  lateSwap: LateSwapApplied | null;
};

function readLateSwap(
  payload: unknown,
  externalById: Map<string, string>,
): LateSwapApplied | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as { slot?: unknown; old_driver_id?: unknown };
  if (value.slot !== "p1" && value.slot !== "p2" && value.slot !== "p3") {
    return null;
  }
  if (typeof value.old_driver_id !== "string") return null;
  const oldDriverExternalId = externalById.get(value.old_driver_id);
  if (!oldDriverExternalId) return null;
  return { slot: value.slot, oldDriverExternalId };
}

function breakdownLines(value: unknown): ScoreBreakdownLine[] {
  if (!value || typeof value !== "object") return [];
  const lines = (value as { lines?: unknown }).lines;
  return Array.isArray(lines) ? (lines as ScoreBreakdownLine[]) : [];
}

export async function loadJokersForSession(
  executor: Db,
  session: { id: string; type: SessionType },
  seasonId: string,
  externalById: Map<string, string>,
): Promise<Map<string, UserJokerContext>> {
  const rows = await executor
    .select()
    .from(seasonJokers)
    .where(
      and(
        eq(seasonJokers.seasonId, seasonId),
        eq(seasonJokers.usedOnSessionId, session.id),
      ),
    );

  const byUser = new Map<string, UserJokerContext>();
  for (const row of rows) {
    const context = byUser.get(row.userId) ?? {
      jokers: {},
      lateSwap: null,
    };
    if (row.type === "DRS_DOUBLE") {
      context.jokers.drsDouble = true;
    } else if (
      row.type === "SUPER_SOFT_DNF_SHIELD" &&
      !isQualifyingSession(session.type)
    ) {
      context.jokers.dnfShield = true;
    } else if (
      row.type === "UNDERCUT_LATE_SWAP" &&
      session.type === "RACE"
    ) {
      context.lateSwap = readLateSwap(row.payloadJson, externalById);
    }
    byUser.set(row.userId, context);
  }
  return byUser;
}

export function toOdds(
  oddsRows: readonly (typeof driverOdds.$inferSelect)[],
  externalById: Map<string, string>,
): DriverOdds[] {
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
  return odds;
}

export function toPicks(
  prediction: PredictionRow,
  external: (driverId: string | null) => string | null,
) {
  return {
    p1: external(prediction.p1DriverId),
    p2: external(prediction.p2DriverId),
    p3: external(prediction.p3DriverId),
    p4: external(prediction.p4DriverId),
    p5: external(prediction.p5DriverId),
    p6: external(prediction.p6DriverId),
    p7: external(prediction.p7DriverId),
    p8: external(prediction.p8DriverId),
    p9: external(prediction.p9DriverId),
    p10: external(prediction.p10DriverId),
    pole: external(prediction.poleDriverId),
    fastest_lap: external(prediction.fastestLapDriverId),
    dnf: external(prediction.dnfDriverId),
  };
}

/** Used for players who filled the Paddock without a grid. */
export const EMPTY_PREDICTION_PICKS = {
  p1: null,
  p2: null,
  p3: null,
  pole: null,
  fastest_lap: null,
  dnf: null,
} as const;

/**
 * V2 Lot A — loads the duel, every Paddock answer of the session and the
 * resolved Safety Car, then assembles the pure scoring context.
 */
export async function loadPaddockContext(
  executor: Db,
  session: { id: string; type: SessionType },
  official: OfficialSessionResult,
  events: { safetyCarDeployed: boolean | null } | null,
  externalById: Map<string, string>,
): Promise<PaddockSessionContext | null> {
  if (session.type !== "RACE") return null;

  const external = (driverId: string | null): string | null =>
    driverId ? (externalById.get(driverId) ?? null) : null;

  const [duel] = await executor
    .select({
      driverAId: paddockDuels.driverAId,
      driverBId: paddockDuels.driverBId,
    })
    .from(paddockDuels)
    .where(eq(paddockDuels.sessionId, session.id))
    .limit(1);

  const picks = await executor
    .select({
      userId: paddockPicks.userId,
      duelDriverId: paddockPicks.duelDriverId,
      safetyCarDeployed: paddockPicks.safetyCarDeployed,
      dnfBucket: paddockPicks.dnfBucket,
    })
    .from(paddockPicks)
    .where(eq(paddockPicks.sessionId, session.id));

  const driverA = duel ? external(duel.driverAId) : null;
  const driverB = duel ? external(duel.driverBId) : null;

  return buildPaddockSessionContext({
    duel:
      driverA && driverB
        ? { driverAExternalId: driverA, driverBExternalId: driverB }
        : null,
    picks: picks.map((pick) => ({
      userId: pick.userId,
      duelDriverExternalId: external(pick.duelDriverId),
      safetyCarDeployed: pick.safetyCarDeployed,
      dnfBucket: pick.dnfBucket,
    })),
    official,
    events,
  });
}

/* -------------------------------------------------------------------------- */
/* Recalculation                                                              */
/* -------------------------------------------------------------------------- */

type InternalRecalcSuccess = {
  ok: true;
  scored: number;
  complete: boolean;
  unknownStatuses: string[];
  adjustments: number;
  notifications: ScoreChangeNotification[];
};

type InternalRecalc = InternalRecalcSuccess | Extract<RecalcResult, { ok: false }>;

/**
 * Scores every prediction of the session against the latest stored result.
 * Runs in a transaction and locks the session row.
 *
 * V1.5:
 * - applies the season jokers and the race streak (§1.1, §1.4);
 * - writes one `score_adjustments` row per changed player;
 * - cascades the streak to the following PROVISIONAL races, in round order,
 *   inside the same transaction;
 * - claims a deduplicated `notification_log` row, sent after the commit.
 *
 * Incomplete results never overwrite existing scores. A FINAL session is
 * frozen unless an admin explicitly reopens it (§1.5).
 */
export async function recalculateSessionScores(
  sessionId: string,
  options: RecalcOptions = {},
): Promise<RecalcResult> {
  const db = getDb();
  const canNotify = getVapidConfig() !== null;

  const outcome = await db.transaction(
    async (tx): Promise<InternalRecalc> => {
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
        .select({ seasonId: grandsPrix.seasonId, round: grandsPrix.round })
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
      const external = (driverId: string | null): string | null =>
        driverId ? (externalById.get(driverId) ?? null) : null;

      const odds = toOdds(
        await executor
          .select()
          .from(driverOdds)
          .where(eq(driverOdds.sessionId, sessionId)),
        externalById,
      );

      const official = buildOfficialSessionResult({
        sessionType: session.type,
        rows: payload.rows,
        poleDriverExternalId: payload.poleDriverExternalId,
        fastestLapDataAvailable: payload.fastestLapDataAvailable,
      });

      const paddockContext = await loadPaddockContext(
        executor,
        session,
        official,
        payload.events ?? null,
        externalById,
      );

      const predictionRows = await executor
        .select()
        .from(predictions)
        .where(eq(predictions.sessionId, sessionId));
      const predictionsByUser = new Map(
        predictionRows.map((row) => [row.userId, row]),
      );

      // V2 Lot A — a player may answer the Paddock without a grid.
      const userIds = new Set<string>(predictionRows.map((row) => row.userId));
      if (paddockContext) {
        for (const userId of paddockContext.picksByUser.keys()) {
          userIds.add(userId);
        }
      }

      const jokersByUser = await loadJokersForSession(
        executor,
        session,
        grandPrix.seasonId,
        externalById,
      );

      const scored: { userId: string; breakdown: ReturnType<typeof scorePrediction> }[] =
        [];

      for (const userId of userIds) {
        const prediction = predictionsByUser.get(userId) ?? null;
        const userJokers = jokersByUser.get(userId);
        const streakBefore =
          session.type === "RACE"
            ? await computeStreakBefore(
                executor,
                userId,
                grandPrix.seasonId,
                grandPrix.round,
              )
            : undefined;

        const breakdown = scorePrediction(
          {
            sessionType: session.type,
            picks: prediction
              ? toPicks(prediction, external)
              : EMPTY_PREDICTION_PICKS,
            odds,
            result: official,
            ...(paddockContext
              ? { paddock: paddockScoringInputForUser(paddockContext, userId) }
              : {}),
          },
          {
            v15: {
              jokers: userJokers?.jokers,
              streakBefore,
              lateSwap: userJokers?.lateSwap ?? undefined,
            },
          },
        );
        scored.push({ userId, breakdown });
      }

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

      const existingRows = await executor
        .select()
        .from(sessionScores)
        .where(eq(sessionScores.sessionId, sessionId));
      const existingByUser = new Map(
        existingRows.map((row) => [row.userId, row]),
      );

      const reopen =
        options.reopenFinal === true && session.status === "FINAL";
      const scoreStatus =
        session.status === "FINAL" && !reopen ? "FINAL" : "PROVISIONAL";
      const nextSessionStatus =
        session.status === "FINAL" && !reopen ? "FINAL" : "PROVISIONAL";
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

      await executor
        .update(sessions)
        .set({ status: nextSessionStatus, resultsFetchedAt: now })
        .where(eq(sessions.id, sessionId));

      const resultsHash = resultRow!.resultsHash;
      const primaryDrafts = diffSessionScores({
        sessionId,
        existing: existingRows.map((row) => ({
          userId: row.userId,
          pointsAwarded: row.pointsAwarded,
        })),
        next: scored.map((entry) => ({
          userId: entry.userId,
          pointsAwarded: entry.breakdown.total,
        })),
        reason: options.reason ?? "RESULT_CHANGE",
        resultsHash,
      });

      // V1.5 §1.4 — only a change in the number of exact podium positions
      // modifies the streak, and therefore the following races.
      const cascadeUsers = new Set<string>();
      if (session.type === "RACE") {
        for (const entry of scored) {
          const previous = existingByUser.get(entry.userId);
          const previousCount = countExactPodiumPositions(
            previous
              ? { lines: breakdownLines(previous.breakdownJson) }
              : null,
          );
          if (previousCount !== countExactPodiumPositions(entry.breakdown)) {
            cascadeUsers.add(entry.userId);
          }
        }
      }

      const cascadeDrafts =
        cascadeUsers.size > 0
          ? await cascadeStreak({
              executor,
              seasonId: grandPrix.seasonId,
              currentRound: grandPrix.round,
              userIds: cascadeUsers,
              resultsHash,
              externalById,
            })
          : [];

      const allDrafts = [...primaryDrafts, ...cascadeDrafts];

      if (allDrafts.length > 0) {
        await executor.insert(scoreAdjustments).values(allDrafts);
      }

      // V1.5 §3.4 — badges are provisional while the race is, then frozen.
      await recalculateLeagueAwards(executor, sessionId, scoreStatus);

      const notifications: ScoreChangeNotification[] = [];
      if (canNotify && allDrafts.length > 0) {
        const grouped = groupAdjustmentsByUser(allDrafts);
        for (const [userId, userAdjustments] of grouped) {
          const claimed = await executor
            .insert(notificationLog)
            .values({ userId, kind: "SCORE_CHANGE", ref: resultsHash })
            .onConflictDoNothing()
            .returning({ userId: notificationLog.userId });

          if (claimed.length === 0) continue;

          notifications.push({
            userId,
            adjustments: userAdjustments,
            url: `/gp?gp=${session.grandPrixId}&session=${session.type}`,
            ref: resultsHash,
          });
        }
      }

      return {
        ok: true,
        scored: scored.length,
        complete,
        unknownStatuses: [...official.unknownStatuses],
        adjustments: allDrafts.length,
        notifications,
      };
    },
  );

  if (!outcome.ok) return outcome;

  const notified = await sendScoreChangeNotifications(outcome.notifications);

  return {
    ok: true,
    scored: outcome.scored,
    complete: outcome.complete,
    unknownStatuses: outcome.unknownStatuses,
    adjustments: outcome.adjustments,
    notified,
  };
}

/**
 * Recomputes the streak-dependent scores of later PROVISIONAL races for the
 * affected players, in round order. FINAL races stay frozen: a late penalty
 * still requires the admin "Rouvrir et recalculer" action (§1.5).
 */
async function cascadeStreak(input: {
  executor: Db;
  seasonId: string;
  currentRound: number;
  userIds: ReadonlySet<string>;
  resultsHash: string;
  externalById: Map<string, string>;
}): Promise<ScoreAdjustmentDraft[]> {
  if (input.userIds.size === 0) return [];

  const laterRaces = await input.executor
    .select({
      id: sessions.id,
      type: sessions.type,
      status: sessions.status,
      round: grandsPrix.round,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(
      and(
        eq(grandsPrix.seasonId, input.seasonId),
        eq(sessions.type, "RACE"),
        gt(grandsPrix.round, input.currentRound),
        inArray(sessions.status, ["PROVISIONAL", "FINAL"]),
      ),
    )
    .orderBy(asc(grandsPrix.round));

  const drafts: ScoreAdjustmentDraft[] = [];

  for (const race of laterRaces) {
    if (race.status === "FINAL") continue;

    const [resultRow] = await input.executor
      .select()
      .from(sessionResults)
      .where(eq(sessionResults.sessionId, race.id))
      .orderBy(desc(sessionResults.fetchedAt))
      .limit(1);
    if (!resultRow) continue;

    const payload = parseStoredResultPayload(resultRow.payloadJson);
    if (!payload || payload.sessionType !== "RACE") continue;

    const official = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: payload.rows,
      poleDriverExternalId: payload.poleDriverExternalId,
      fastestLapDataAvailable: payload.fastestLapDataAvailable,
    });

    const paddockContext = await loadPaddockContext(
      input.executor,
      { id: race.id, type: "RACE" },
      official,
      payload.events ?? null,
      input.externalById,
    );

    const odds = toOdds(
      await input.executor
        .select()
        .from(driverOdds)
        .where(eq(driverOdds.sessionId, race.id)),
      input.externalById,
    );

    const predictionRows = await input.executor
      .select()
      .from(predictions)
      .where(eq(predictions.sessionId, race.id));
    const predictionsByUser = new Map(
      predictionRows.map((row) => [row.userId, row]),
    );

    const existingRows = await input.executor
      .select()
      .from(sessionScores)
      .where(eq(sessionScores.sessionId, race.id));
    const existingByUser = new Map(
      existingRows.map((row) => [row.userId, row]),
    );

    const jokersByUser = await loadJokersForSession(
      input.executor,
      { id: race.id, type: "RACE" },
      input.seasonId,
      input.externalById,
    );

    for (const userId of input.userIds) {
      const prediction = predictionsByUser.get(userId) ?? null;
      const paddockPick = paddockContext?.picksByUser.get(userId);
      const existing = existingByUser.get(userId);
      if ((!prediction && !paddockPick) || !existing) continue;

      const userJokers = jokersByUser.get(userId);
      const streakBefore = await computeStreakBefore(
        input.executor,
        userId,
        input.seasonId,
        race.round,
      );

      const breakdown = scorePrediction(
        {
          sessionType: "RACE",
          picks: prediction
            ? toPicks(prediction, (driverId) =>
                driverId ? (input.externalById.get(driverId) ?? null) : null,
              )
            : EMPTY_PREDICTION_PICKS,
          odds,
          result: official,
          ...(paddockContext
            ? { paddock: paddockScoringInputForUser(paddockContext, userId) }
            : {}),
        },
        {
          v15: {
            jokers: userJokers?.jokers,
            streakBefore,
            lateSwap: userJokers?.lateSwap ?? undefined,
          },
        },
      );

      if (!breakdown.complete) continue;

      const pointsChanged = existing.pointsAwarded !== breakdown.total;
      const exactPositionsChanged =
        countExactPodiumPositions({
          lines: breakdownLines(existing.breakdownJson),
        }) !== countExactPodiumPositions(breakdown);

      // Even when the total is unchanged, the stored breakdown (and therefore
      // the streak signal of the following races) may differ.
      if (!pointsChanged && !exactPositionsChanged) continue;

      const now = new Date();
      await input.executor
        .update(sessionScores)
        .set({
          pointsAwarded: breakdown.total,
          breakdownJson: breakdown,
          status: "PROVISIONAL",
          calculatedAtUtc: now,
        })
        .where(eq(sessionScores.id, existing.id));

      if (pointsChanged) {
        drafts.push({
          userId,
          sessionId: race.id,
          oldPoints: existing.pointsAwarded,
          newPoints: breakdown.total,
          delta: breakdown.total - existing.pointsAwarded,
          reason: "STREAK_CASCADE",
          resultsHash: input.resultsHash,
        });
      }
    }
  }

  return drafts;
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

    // Freeze the weekend badges with the same underlying scores.
    await recalculateLeagueAwards(
      tx as unknown as Db,
      sessionId,
      "FINAL",
    );

    return true;
  });
}
