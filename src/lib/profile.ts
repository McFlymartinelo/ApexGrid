import { and, eq, inArray } from "drizzle-orm";

import { getDb } from "./db";
import {
  grandsPrix,
  leagueAwards,
  leagueMembers,
  leagues,
  seasons,
  sessionScores,
  sessions,
  users,
} from "./db/schema";
import { rankMembers } from "./league-ranking";
import { loadSeasonPickPoints } from "./season-picks-service";
import { computeStreakBefore } from "./streak-service";
import { BADGE_LABELS, type BadgeType } from "./badges";
import type { SessionType } from "./domain";

export type ProfileStats = {
  seasonYear: number | null;
  /** Total of the session points of the active season. */
  totalPoints: number;
  /** Number of scored sessions (qualifying, sprint and race). */
  scoredSessions: number;
  /** Best single-session score, and which GP/session it came from. */
  best: { points: number; grandPrixName: string; sessionType: SessionType } | null;
  leaguesCount: number;
  /** Mean points per scored session, rounded. */
  averagePoints: number;
  /** Current consecutive-race streak (V1.5 §1.4). */
  streak: number;
  /** Rank of the player in each of their leagues. */
  leagueRanks: { leagueId: string; name: string; rank: number; members: number }[];
  badges: { type: BadgeType; label: string; count: number }[];
};

export async function getProfileStats(userId: string): Promise<ProfileStats> {
  const db = getDb();

  const [season] = await db
    .select({ id: seasons.id, year: seasons.year })
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);

  const [memberships, awards] = await Promise.all([
    db
      .select({ leagueId: leagueMembers.leagueId })
      .from(leagueMembers)
      .where(eq(leagueMembers.userId, userId)),
    db
      .select({ badgeType: leagueAwards.badgeType })
      .from(leagueAwards)
      .where(eq(leagueAwards.userId, userId)),
  ]);

  const badgeCounts = new Map<BadgeType, number>();
  for (const award of awards) {
    badgeCounts.set(award.badgeType, (badgeCounts.get(award.badgeType) ?? 0) + 1);
  }
  const badges = [...badgeCounts.entries()].map(([type, count]) => ({
    type,
    label: BADGE_LABELS[type],
    count,
  }));

  if (!season) {
    return {
      seasonYear: null,
      totalPoints: 0,
      scoredSessions: 0,
      best: null,
      leaguesCount: memberships.length,
      averagePoints: 0,
      streak: 0,
      leagueRanks: [],
      badges,
    };
  }

  const scoreRows = await db
    .select({
      points: sessionScores.pointsAwarded,
      sessionType: sessions.type,
      grandPrixName: grandsPrix.name,
    })
    .from(sessionScores)
    .innerJoin(sessions, eq(sessions.id, sessionScores.sessionId))
    .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
    .where(
      and(eq(sessionScores.userId, userId), eq(grandsPrix.seasonId, season.id)),
    );

  let best: ProfileStats["best"] = null;
  let total = 0;
  for (const row of scoreRows) {
    total += row.points;
    if (best === null || row.points > best.points) {
      best = {
        points: row.points,
        grandPrixName: row.grandPrixName,
        sessionType: row.sessionType,
      };
    }
  }

  return {
    seasonYear: season.year,
    totalPoints: total,
    scoredSessions: scoreRows.length,
    best: best !== null && best.points > 0 ? best : null,
    leaguesCount: memberships.length,
    averagePoints: scoreRows.length > 0 ? Math.round(total / scoreRows.length) : 0,
    streak: await computeStreakBefore(db, userId, season.id, 9999),
    leagueRanks: await loadLeagueRanks(userId, season.id, memberships.map((m) => m.leagueId)),
    badges,
  };
}

async function loadLeagueRanks(
  userId: string,
  seasonId: string,
  leagueIds: string[],
): Promise<ProfileStats["leagueRanks"]> {
  if (leagueIds.length === 0) return [];
  const db = getDb();

  const leagueRows = await db
    .select({ id: leagues.id, name: leagues.name })
    .from(leagues)
    .where(and(inArray(leagues.id, leagueIds), eq(leagues.seasonId, seasonId)));

  const result: ProfileStats["leagueRanks"] = [];
  for (const league of leagueRows) {
    const members = await db
      .select({ userId: leagueMembers.userId, displayName: users.displayName })
      .from(leagueMembers)
      .innerJoin(users, eq(users.id, leagueMembers.userId))
      .where(eq(leagueMembers.leagueId, league.id));
    const ids = members.map((m) => m.userId);

    const scores = await db
      .select({ userId: sessionScores.userId, points: sessionScores.pointsAwarded })
      .from(sessionScores)
      .innerJoin(sessions, eq(sessions.id, sessionScores.sessionId))
      .innerJoin(grandsPrix, eq(grandsPrix.id, sessions.grandPrixId))
      .where(and(inArray(sessionScores.userId, ids), eq(grandsPrix.seasonId, seasonId)));
    const totals = new Map<string, number>();
    for (const row of scores) {
      totals.set(row.userId, (totals.get(row.userId) ?? 0) + row.points);
    }
    const bonus = await loadSeasonPickPoints(db, seasonId, ids);
    for (const [id, points] of bonus) totals.set(id, (totals.get(id) ?? 0) + points);

    const ranked = rankMembers(
      members.map((m) => ({
        userId: m.userId,
        displayName: m.displayName,
        totalPoints: totals.get(m.userId) ?? 0,
        lastFinalPoints: 0,
        provisional: false,
        isMe: m.userId === userId,
        isOwner: false,
        avatarSeed: "",
      })),
    );
    result.push({
      leagueId: league.id,
      name: league.name,
      rank: ranked.findIndex((m) => m.userId === userId) + 1,
      members: ranked.length,
    });
  }
  return result;
}


export async function getProfileAppearance(userId: string) {
  const [row] = await getDb()
    .select({
      avatarColor: users.avatarColor,
      favoriteDriver: users.favoriteDriver,
      favoriteTeam: users.favoriteTeam,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return {
    avatarColor: row?.avatarColor ?? null,
    favoriteDriver: row?.favoriteDriver ?? null,
    favoriteTeam: row?.favoriteTeam ?? null,
  };
}
