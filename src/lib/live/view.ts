import { and, eq, inArray, ne } from "drizzle-orm";

import { getDb } from "../db";
import {
  drivers,
  grandsPrix,
  leagueMembers,
  leagues,
  liveLeagueRanks,
  liveSessionScores,
  liveState,
  sessionScores,
  sessions,
  users,
} from "../db/schema";
import type { SessionStatus, SessionType } from "../domain";
import { getEffectiveStatus } from "../session-status";
import type { LiveHealth } from "./service";
import { liveStreamAccess } from "./sse";
import { parseLiveStatePayload, type LiveStatePayload } from "./types";

/**
 * V2 Lot C — read model shared by the SSE snapshot and the polling fallback.
 * It never writes anything.
 */

export type LiveMemberView = {
  userId: string;
  displayName: string;
  avatarSeed: string;
  isMe: boolean;
  livePoints: number;
  officialPoints: number;
  totalPoints: number;
  rank: number;
  prevRank: number | null;
  /** Positive = gained places, negative = lost places. */
  delta: number;
};

export type LiveDriverView = {
  driverNumber: number;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
  position: number | null;
  lapsCompleted: number | null;
  bestLapSec: number | null;
  retired: boolean;
  /** V3 — optional live enrichment (replay-safe). */
  gapToLeader: string | null;
  interval: string | null;
  tyreCompound: "SOFT" | "MEDIUM" | "HARD" | "INTERMEDIATE" | "WET" | null;
  tyreAge: number | null;
  /** 0–1 position along the track, used by the mini-map. */
  trackProgress: number | null;
};

export type LiveLeaderboardSnapshot = {
  sessionId: string;
  leagueId: string;
  sessionType: SessionType;
  status: SessionStatus;
  health: LiveHealth;
  version: number;
  capturedAtUtc: string | null;
  safetyCarDeployed: boolean | null;
  /** Lap being raced by the leader, null when the source does not give it. */
  currentLap: number | null;
  totalLaps: number | null;
  members: LiveMemberView[];
  drivers: LiveDriverView[];
};

export type LiveViewReason =
  | "SESSION_NOT_FOUND"
  | "LEAGUE_NOT_MEMBER"
  | "NOT_REVEALED"
  | "NOT_LIVE_SESSION"
  | "NO_LIVE_STATE";

export type LiveViewResult =
  | {
      ok: true;
      snapshot: LiveLeaderboardSnapshot;
      state: LiveStatePayload;
    }
  | { ok: false; reason: LiveViewReason };

export async function getLiveLeaderboardView(input: {
  sessionId: string;
  leagueId: string;
  viewerId: string;
  now?: Date;
}): Promise<LiveViewResult> {
  const db = getDb();
  const now = input.now ?? new Date();

  const [session] = await db
    .select({
      id: sessions.id,
      type: sessions.type,
      status: sessions.status,
      startsAtUtc: sessions.startsAtUtc,
      endsAtUtc: sessions.endsAtUtc,
      lockAtUtc: sessions.lockAtUtc,
      revealAtUtc: sessions.revealAtUtc,
      openf1SessionKey: sessions.openf1SessionKey,
      seasonId: grandsPrix.seasonId,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(eq(sessions.id, input.sessionId))
    .limit(1);
  if (!session) return { ok: false, reason: "SESSION_NOT_FOUND" };

  const [league] = await db
    .select({ id: leagues.id, seasonId: leagues.seasonId })
    .from(leagues)
    .where(
      and(
        eq(leagues.id, input.leagueId),
        eq(leagues.seasonId, session.seasonId),
      ),
    )
    .limit(1);
  if (!league) return { ok: false, reason: "LEAGUE_NOT_MEMBER" };

  const [membership] = await db
    .select({ userId: leagueMembers.userId })
    .from(leagueMembers)
    .where(
      and(
        eq(leagueMembers.leagueId, league.id),
        eq(leagueMembers.userId, input.viewerId),
      ),
    )
    .limit(1);
  const access = liveStreamAccess({
    isMember: Boolean(membership),
    sessionType: session.type,
    revealAtUtc: session.revealAtUtc,
    now,
  });
  if (!access.allowed) {
    return {
      ok: false,
      reason:
        access.reason === "NOT_MEMBER"
          ? "LEAGUE_NOT_MEMBER"
          : access.reason,
    };
  }

  const [stateRow] = await db
    .select()
    .from(liveState)
    .where(eq(liveState.sessionId, session.id))
    .limit(1);
  if (!stateRow) return { ok: false, reason: "NO_LIVE_STATE" };

  const state = parseLiveStatePayload(stateRow.payloadJson);
  if (!state) return { ok: false, reason: "NO_LIVE_STATE" };

  const memberRows = await db
    .select({
      userId: leagueMembers.userId,
      displayName: users.displayName,
      avatarSeed: users.avatarSeed,
    })
    .from(leagueMembers)
    .innerJoin(users, eq(users.id, leagueMembers.userId))
    .where(eq(leagueMembers.leagueId, league.id));

  const memberIds = memberRows.map((row) => row.userId);

  const [scoreRows, rankRows, officialRows, driverRows] = await Promise.all([
    memberIds.length === 0
      ? []
      : db
          .select({
            userId: liveSessionScores.userId,
            livePoints: liveSessionScores.livePoints,
          })
          .from(liveSessionScores)
          .where(
            and(
              eq(liveSessionScores.sessionId, session.id),
              inArray(liveSessionScores.userId, memberIds),
            ),
          ),
    db
      .select({
        userId: liveLeagueRanks.userId,
        rank: liveLeagueRanks.rank,
        prevRank: liveLeagueRanks.prevRank,
      })
      .from(liveLeagueRanks)
      .where(
        and(
          eq(liveLeagueRanks.leagueId, league.id),
          eq(liveLeagueRanks.sessionId, session.id),
        ),
      ),
    memberIds.length === 0
      ? []
      : db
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
          ),
    db
      .select({
        number: drivers.number,
        code: drivers.code,
        fullName: drivers.fullName,
        teamName: drivers.teamName,
        teamColorHex: drivers.teamColorHex,
      })
      .from(drivers)
      .where(
        and(
          eq(drivers.seasonId, session.seasonId),
          eq(drivers.isActive, true),
        ),
      ),
  ]);

  const liveByUser = new Map(
    scoreRows.map((row) => [row.userId, row.livePoints]),
  );
  const rankByUser = new Map(rankRows.map((row) => [row.userId, row]));
  const officialByUser = new Map<string, number>();
  for (const row of officialRows) {
    officialByUser.set(
      row.userId,
      (officialByUser.get(row.userId) ?? 0) + row.points,
    );
  }
  const driverByNumber = new Map(
    driverRows
      .filter((row) => row.number !== null)
      .map((row) => [row.number!, row]),
  );

  const members: LiveMemberView[] = memberRows.map((member) => {
    const livePoints = liveByUser.get(member.userId) ?? 0;
    const officialPoints = officialByUser.get(member.userId) ?? 0;
    const rank = rankByUser.get(member.userId);
    const currentRank = rank?.rank ?? 0;
    return {
      userId: member.userId,
      displayName: member.displayName,
      avatarSeed: member.avatarSeed,
      isMe: member.userId === input.viewerId,
      livePoints,
      officialPoints,
      totalPoints: officialPoints + livePoints,
      rank: currentRank,
      prevRank: rank?.prevRank ?? null,
      delta:
        rank?.prevRank === null || rank === undefined
          ? 0
          : rank.prevRank - currentRank,
    };
  });

  members.sort((a, b) => {
    if (a.rank !== b.rank) {
      if (a.rank === 0) return 1;
      if (b.rank === 0) return -1;
      return a.rank - b.rank;
    }
    return a.displayName.localeCompare(b.displayName, "fr", {
      sensitivity: "base",
    });
  });

  const driversView: LiveDriverView[] = [...state.drivers]
    .sort((a, b) => {
      const positionA = a.retired
        ? Number.MAX_SAFE_INTEGER
        : (a.position ?? Number.MAX_SAFE_INTEGER);
      const positionB = b.retired
        ? Number.MAX_SAFE_INTEGER
        : (b.position ?? Number.MAX_SAFE_INTEGER);
      return positionA - positionB || a.driverNumber - b.driverNumber;
    })
    .map((driver) => {
      const meta = driverByNumber.get(driver.driverNumber);
      return {
        driverNumber: driver.driverNumber,
        code: meta?.code ?? `#${driver.driverNumber}`,
        fullName: meta?.fullName ?? `Pilote ${driver.driverNumber}`,
        teamName: meta?.teamName ?? "—",
        teamColorHex: meta?.teamColorHex ?? "#94A3B8",
        position: driver.position,
        lapsCompleted: driver.lapsCompleted,
        bestLapSec: driver.bestLapSec,
        retired: driver.retired,
        gapToLeader: driver.gapToLeader ?? null,
        interval: driver.interval ?? null,
        tyreCompound: driver.tyreCompound ?? null,
        tyreAge: driver.tyreAge ?? null,
        trackProgress: driver.trackProgress ?? null,
      };
    });

  const effectiveStatus = getEffectiveStatus(
    {
      status: session.status,
      lockAtUtc: session.lockAtUtc,
      startsAtUtc: session.startsAtUtc,
      endsAtUtc: session.endsAtUtc,
      liveEnabled: session.openf1SessionKey !== null,
    },
    now,
  );

  return {
    ok: true,
    state,
    snapshot: {
      sessionId: session.id,
      leagueId: league.id,
      sessionType: session.type,
      status: effectiveStatus,
      health: stateRow.health,
      version: stateRow.updatedAt.getTime(),
      capturedAtUtc: state.capturedAtUtc,
      safetyCarDeployed: state.safetyCarDeployed,
      currentLap: state.currentLap ?? null,
      totalLaps: state.totalLaps ?? null,
      members,
      drivers: driversView,
    },
  };
}
