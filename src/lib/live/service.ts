import { and, eq, inArray, ne } from "drizzle-orm";

import type { OfficialSessionResult } from "../classification";
import { getDb } from "../db";
import {
  driverOdds,
  drivers,
  grandsPrix,
  leagues,
  leagueMembers,
  liveLeagueRanks,
  liveSessionScores,
  liveState,
  predictions,
  sessionScores,
  sessions,
  users,
} from "../db/schema";
import type { SessionType } from "../domain";
import { paddockScoringInputForUser } from "../paddock-context";
import {
  EMPTY_PREDICTION_PICKS,
  getLatestStoredResult,
  loadJokersForSession,
  loadPaddockContext,
  toOdds,
  toPicks,
} from "../results/service";
import { scorePrediction } from "../scoring";
import { computeStreakBefore } from "../streak-service";
import { notifyLiveUpdate } from "./notify";
import { buildProvisionalResult } from "./provisional";
import { computeLiveLeagueRanks } from "./ranks";
import type { LiveSnapshot } from "./replay";
import {
  liveStatePayloadSchema,
  parseLiveStatePayload,
  type LiveStatePayload,
} from "./types";

/**
 * V2 Lot C — live ingestion and estimation.
 *
 * This service writes only `live_state`, `live_session_scores` and
 * `live_league_ranks`. It **never writes `session_scores`**; official results
 * remain the exclusive responsibility of the Jolpica worker.
 */

export type LiveHealth = "OK" | "DEGRADED" | "BLOCKED";

export type LiveIngestResult = {
  ok: boolean;
  health: LiveHealth;
  complete: boolean;
  unmappedDriverNumbers: number[];
  scored: number;
  leagues: number;
  reason?:
    | "SESSION_NOT_FOUND"
    | "NOT_LIVE_SESSION"
    | "INVALID_SNAPSHOT"
    | "UNMAPPED_DRIVERS"
    | "STATE_INCOMPLETE"
    | "SOURCE_UNAVAILABLE";
};

type LiveSessionRow = {
  id: string;
  type: SessionType;
  grandPrixId: string;
  seasonId: string;
  round: number;
  openf1SessionKey: number | null;
};

async function loadLiveSession(
  sessionId: string,
): Promise<LiveSessionRow | null> {
  const db = getDb();
  const [row] = await db
    .select({
      id: sessions.id,
      type: sessions.type,
      grandPrixId: sessions.grandPrixId,
      seasonId: grandsPrix.seasonId,
      round: grandsPrix.round,
      openf1SessionKey: sessions.openf1SessionKey,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(eq(sessions.id, sessionId))
    .limit(1);
  return row ?? null;
}

async function loadPole(
  session: LiveSessionRow,
): Promise<string | null> {
  if (session.type !== "RACE") return null;

  const db = getDb();
  const [qualifying] = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(
      and(
        eq(sessions.grandPrixId, session.grandPrixId),
        eq(sessions.type, "QUALIFYING"),
      ),
    )
    .limit(1);
  if (!qualifying) return null;

  const result = await getLatestStoredResult(qualifying.id);
  return (
    result?.payload.poleDriverExternalId ??
    result?.payload.rows.find((row) => row.position === 1)?.driverExternalId ??
    null
  );
}

async function upsertLiveState(
  sessionId: string,
  state: LiveStatePayload,
  health: LiveHealth,
): Promise<Date> {
  const db = getDb();
  const now = new Date();
  await db
    .insert(liveState)
    .values({
      sessionId,
      payloadJson: state,
      health,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: liveState.sessionId,
      set: { payloadJson: state, health, updatedAt: now },
    });
  return now;
}

async function markDegraded(
  sessionId: string,
  state: LiveStatePayload,
): Promise<Date> {
  const db = getDb();
  const [existing] = await db
    .select({ sessionId: liveState.sessionId })
    .from(liveState)
    .where(eq(liveState.sessionId, sessionId))
    .limit(1);

  if (existing) {
    // Keep the last valid payload and scores; only the health changes.
    const now = new Date();
    await db
      .update(liveState)
      .set({ health: "DEGRADED", updatedAt: now })
      .where(eq(liveState.sessionId, sessionId));
    return now;
  }

  return upsertLiveState(sessionId, state, "DEGRADED");
}

async function scoreAndRank(input: {
  session: LiveSessionRow;
  state: LiveStatePayload;
  official: OfficialSessionResult;
  externalById: Map<string, string>;
}): Promise<{ scored: number; leagues: number }> {
  const db = getDb();
  const { session, state, official, externalById } = input;

  const oddsRows = await db
    .select()
    .from(driverOdds)
    .where(eq(driverOdds.sessionId, session.id));
  const odds = toOdds(oddsRows, externalById);

  const predictionRows = await db
    .select()
    .from(predictions)
    .where(eq(predictions.sessionId, session.id));
  const predictionsByUser = new Map(
    predictionRows.map((row) => [row.userId, row]),
  );

  const paddockContext = await loadPaddockContext(
    db,
    { id: session.id, type: session.type },
    official,
    { safetyCarDeployed: state.safetyCarDeployed },
    externalById,
  );

  const jokersByUser = await loadJokersForSession(
    db,
    { id: session.id, type: session.type },
    session.seasonId,
    externalById,
  );

  const userIds = new Set<string>(predictionRows.map((row) => row.userId));
  if (paddockContext) {
    for (const userId of paddockContext.picksByUser.keys()) {
      userIds.add(userId);
    }
  }

  const external = (driverId: string | null): string | null =>
    driverId ? (externalById.get(driverId) ?? null) : null;

  const livePoints = new Map<string, number>();

  for (const userId of userIds) {
    const prediction = predictionsByUser.get(userId) ?? null;
    const userJokers = jokersByUser.get(userId);
    const streakBefore =
      session.type === "RACE"
        ? await computeStreakBefore(
            db,
            userId,
            session.seasonId,
            session.round,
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

    livePoints.set(userId, breakdown.total);
  }

  const leagueRows = await db
    .select({ id: leagues.id })
    .from(leagues)
    .where(eq(leagues.seasonId, session.seasonId));

  await db.transaction(async (tx) => {
    await tx
      .delete(liveSessionScores)
      .where(eq(liveSessionScores.sessionId, session.id));

    if (livePoints.size > 0) {
      await tx.insert(liveSessionScores).values(
        [...livePoints.entries()].map(([userId, points]) => ({
          userId,
          sessionId: session.id,
          livePoints: points,
          updatedAtUtc: new Date(),
        })),
      );
    }

    for (const league of leagueRows) {
      const memberRows = await tx
        .select({
          userId: leagueMembers.userId,
          displayName: users.displayName,
        })
        .from(leagueMembers)
        .innerJoin(users, eq(users.id, leagueMembers.userId))
        .where(eq(leagueMembers.leagueId, league.id));

      const memberIds = memberRows.map((row) => row.userId);
      const officialRows =
        memberIds.length === 0
          ? []
          : await tx
              .select({
                userId: sessionScores.userId,
                points: sessionScores.pointsAwarded,
              })
              .from(sessionScores)
              .innerJoin(sessions, eq(sessionScores.sessionId, sessions.id))
              .innerJoin(
                grandsPrix,
                eq(sessions.grandPrixId, grandsPrix.id),
              )
              .where(
                and(
                  inArray(sessionScores.userId, memberIds),
                  eq(grandsPrix.seasonId, session.seasonId),
                  ne(sessionScores.sessionId, session.id),
                ),
              );

      const officialByUser = new Map<string, number>();
      for (const row of officialRows) {
        officialByUser.set(
          row.userId,
          (officialByUser.get(row.userId) ?? 0) + row.points,
        );
      }

      const previousRows = await tx
        .select({
          userId: liveLeagueRanks.userId,
          rank: liveLeagueRanks.rank,
        })
        .from(liveLeagueRanks)
        .where(
          and(
            eq(liveLeagueRanks.leagueId, league.id),
            eq(liveLeagueRanks.sessionId, session.id),
          ),
        );

      const ranks = computeLiveLeagueRanks({
        members: memberRows.map((member) => ({
          userId: member.userId,
          displayName: member.displayName,
          officialPoints: officialByUser.get(member.userId) ?? 0,
          livePoints: livePoints.get(member.userId) ?? 0,
        })),
        previousRanks: new Map(
          previousRows.map((row) => [row.userId, row.rank]),
        ),
      });

      await tx
        .delete(liveLeagueRanks)
        .where(
          and(
            eq(liveLeagueRanks.leagueId, league.id),
            eq(liveLeagueRanks.sessionId, session.id),
          ),
        );

      if (ranks.length > 0) {
        await tx.insert(liveLeagueRanks).values(
          ranks.map((row) => ({
            leagueId: league.id,
            sessionId: session.id,
            userId: row.userId,
            rank: row.rank,
            prevRank: row.prevRank,
            updatedAtUtc: new Date(),
          })),
        );
      }
    }
  });

  return { scored: livePoints.size, leagues: leagueRows.length };
}

/**
 * Ingests one normalised snapshot. Incomplete or unmapped states never
 * overwrite the last valid scoring state. `rescore: false` keeps the stored
 * points and ranks, for an update that cannot change them (gaps, tyres, laps).
 */
export async function ingestLiveSnapshot(input: {
  sessionId: string;
  snapshot: LiveSnapshot;
  rescore?: boolean;
}): Promise<LiveIngestResult> {
  const session = await loadLiveSession(input.sessionId);
  if (!session) {
    return {
      ok: false,
      health: "BLOCKED",
      complete: false,
      unmappedDriverNumbers: [],
      scored: 0,
      leagues: 0,
      reason: "SESSION_NOT_FOUND",
    };
  }

  if (session.type !== "RACE" && session.type !== "SPRINT") {
    return {
      ok: false,
      health: "BLOCKED",
      complete: false,
      unmappedDriverNumbers: [],
      scored: 0,
      leagues: 0,
      reason: "NOT_LIVE_SESSION",
    };
  }

  const db = getDb();
  const driverRows = await db
    .select({
      id: drivers.id,
      externalId: drivers.externalId,
      number: drivers.number,
    })
    .from(drivers)
    .where(
      and(
        eq(drivers.seasonId, session.seasonId),
        eq(drivers.isActive, true),
      ),
    );

  const externalById = new Map(
    driverRows.map((driver) => [driver.id, driver.externalId]),
  );
  const driverExternalIdByNumber = new Map<number, string>();
  let duplicateNumber = false;

  for (const driver of driverRows) {
    if (driver.number === null) continue;
    if (driverExternalIdByNumber.has(driver.number)) {
      duplicateNumber = true;
      break;
    }
    driverExternalIdByNumber.set(driver.number, driver.externalId);
  }

  const state: LiveStatePayload = {
    capturedAtUtc: new Date().toISOString(),
    sessionType: session.type,
    openf1SessionKey: session.openf1SessionKey,
    drivers: input.snapshot.drivers,
    safetyCarDeployed: input.snapshot.safetyCarDeployed,
    currentLap: input.snapshot.currentLap ?? null,
    totalLaps: input.snapshot.totalLaps ?? null,
  };

  const parsed = liveStatePayloadSchema.safeParse(state);
  if (!parsed.success) {
    return {
      ok: false,
      health: "BLOCKED",
      complete: false,
      unmappedDriverNumbers: [],
      scored: 0,
      leagues: 0,
      reason: "INVALID_SNAPSHOT",
    };
  }

  if (duplicateNumber) {
    console.error(
      `[live] duplicate driver number for session ${session.id}; live blocked.`,
    );
    const version = await upsertLiveState(session.id, state, "BLOCKED");
    await notifyLiveUpdate({
      sessionId: session.id,
      version: version.getTime(),
    });
    return {
      ok: false,
      health: "BLOCKED",
      complete: false,
      unmappedDriverNumbers: [],
      scored: 0,
      leagues: 0,
      reason: "UNMAPPED_DRIVERS",
    };
  }

  const pole = await loadPole(session);
  const provisional = buildProvisionalResult({
    state,
    driverExternalIdByNumber,
    poleDriverExternalId: pole,
  });

  if (provisional.unmappedDriverNumbers.length > 0) {
    console.error(
      `[live] unmapped driver number(s) for session ${session.id}: ${provisional.unmappedDriverNumbers.join(", ")}. Live blocked.`,
    );
    const version = await upsertLiveState(session.id, state, "BLOCKED");
    await notifyLiveUpdate({
      sessionId: session.id,
      version: version.getTime(),
    });
    return {
      ok: false,
      health: "BLOCKED",
      complete: false,
      unmappedDriverNumbers: provisional.unmappedDriverNumbers,
      scored: 0,
      leagues: 0,
      reason: "UNMAPPED_DRIVERS",
    };
  }

  if (!provisional.complete) {
    const version = await markDegraded(session.id, state);
    await notifyLiveUpdate({
      sessionId: session.id,
      version: version.getTime(),
    });
    return {
      ok: false,
      health: "DEGRADED",
      complete: false,
      unmappedDriverNumbers: [],
      scored: 0,
      leagues: 0,
      reason: "STATE_INCOMPLETE",
    };
  }

  const version = await upsertLiveState(session.id, state, "OK");
  const scored =
    input.rescore === false
      ? { scored: 0, leagues: 0 }
      : await scoreAndRank({
          session,
          state,
          official: provisional.result,
          externalById,
        });
  await notifyLiveUpdate({
    sessionId: session.id,
    version: version.getTime(),
  });

  return {
    ok: true,
    health: "OK",
    complete: true,
    unmappedDriverNumbers: [],
    scored: scored.scored,
    leagues: scored.leagues,
  };
}

/** Latest valid live state, for the SSE snapshot (C3) and the UI (C4). */
export async function getLiveState(sessionId: string): Promise<{
  payload: LiveStatePayload | null;
  health: LiveHealth;
  updatedAt: Date;
} | null> {
  const db = getDb();
  const [row] = await db
    .select()
    .from(liveState)
    .where(eq(liveState.sessionId, sessionId))
    .limit(1);
  if (!row) return null;
  return {
    payload: parseLiveStatePayload(row.payloadJson),
    health: row.health,
    updatedAt: row.updatedAt,
  };
}
