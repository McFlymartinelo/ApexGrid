import { and, asc, eq, inArray } from "drizzle-orm";

import { getDb } from "./db";
import { getSeasonVersion } from "./season-version";
import {
  drivers,
  grandsPrix,
  leagueAwards,
  leagueMembers,
  leagueTeamMembers,
  leagueTeams,
  leagues,
  predictions,
  seasonJokers,
  seasons,
  sessionScores,
  sessions,
  users,
} from "./db/schema";
import type { DraftPicks } from "./grid-picks";
import { loadLeagueRace } from "./league-race-service";
import { rankMembers } from "./league-ranking";
import type {
  LeagueAwardView,
  LeagueLiveView,
  LeagueMemberView,
  LeaguesView,
  LeagueTeamsView,
  MemberGrid,
  RankedLeagueMember,
} from "./league-types";
import { getLiveLeaderboardView } from "./live/view";
import { memberRide } from "./member-ride";
import {
  canEditLeagueTeams,
  computeTeamStandings,
} from "./teams";
import {
  getPredictionVisibility,
  toVisibleJokers,
} from "./prediction-visibility";
import { loadSeasonPickPoints } from "./season-picks-service";
import { getWeekendView } from "./weekend";

/**
 * Loads a league the viewer belongs to. The `leagueId` query parameter is only
 * matched against the viewer's own memberships, which closes IDOR access to
 * another league.
 */
export async function getLeaguesView(
  viewerId: string,
  options: { leagueId?: string; sessionType?: string } = {},
  now: Date = new Date(),
): Promise<LeaguesView | null> {
  const db = getDb();

  const [season] = await db
    .select()
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);

  if (!season) return null;
  const version = await getSeasonVersion(season.year, now);

  const leagueRows = await db
    .select({
      id: leagues.id,
      name: leagues.name,
      inviteCode: leagues.inviteCode,
      ownerId: leagues.ownerId,
      seasonId: leagues.seasonId,
    })
    .from(leagues)
    .innerJoin(leagueMembers, eq(leagueMembers.leagueId, leagues.id))
    .where(
      and(
        eq(leagueMembers.userId, viewerId),
        eq(leagues.seasonId, season.id),
      ),
    )
    .orderBy(asc(leagues.name));

  const leagueSummaries = leagueRows.map((row) => ({
    id: row.id,
    name: row.name,
    inviteCode: row.inviteCode,
    isOwner: row.ownerId === viewerId,
  }));

  if (leagueRows.length === 0) {
    return {
      seasonYear: season.year,
      version,
      leagues: [],
      selectedLeague: null,
      ranking: [],
      weekend: null,
      selectedSession: null,
      memberGrids: [],
      weekendAwards: [],
      hasProvisionalScores: false,
      race: null,
      teams: null,
      live: null,
    };
  }

  const selectedRow =
    leagueRows.find((row) => row.id === options.leagueId) ?? leagueRows[0]!;
  const selectedLeague =
    leagueSummaries.find((league) => league.id === selectedRow.id) ??
    leagueSummaries[0]!;

  const [memberRows, driverRows] = await Promise.all([
    db
      .select({
        userId: leagueMembers.userId,
        displayName: users.displayName,
        avatarSeed: users.avatarSeed,
        avatarColor: users.avatarColor,
        avatarUpdatedAt: users.avatarUpdatedAt,
        favoriteDriver: users.favoriteDriver,
        favoriteTeam: users.favoriteTeam,
      })
      .from(leagueMembers)
      .innerJoin(users, eq(users.id, leagueMembers.userId))
      .where(eq(leagueMembers.leagueId, selectedRow.id)),
    db
      .select()
      .from(drivers)
      .where(eq(drivers.seasonId, selectedRow.seasonId))
      .orderBy(asc(drivers.fullName)),
  ]);

  const memberIds = memberRows.map((member) => member.userId);

  const scoreRows =
    memberIds.length === 0
      ? []
      : await db
          .select({
            userId: sessionScores.userId,
            sessionId: sessionScores.sessionId,
            points: sessionScores.pointsAwarded,
            scoreStatus: sessionScores.status,
            sessionStatus: sessions.status,
            endsAtUtc: sessions.endsAtUtc,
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
              eq(grandsPrix.seasonId, selectedRow.seasonId),
            ),
          );

  const totals = new Map<string, number>();
  const lastFinal = new Map<string, { points: number; endsAt: number }>();
  const provisionalUsers = new Set<string>();

  for (const row of scoreRows) {
    totals.set(row.userId, (totals.get(row.userId) ?? 0) + row.points);

    if (row.scoreStatus === "PROVISIONAL") {
      provisionalUsers.add(row.userId);
    }

    if (row.scoreStatus === "FINAL" && row.sessionStatus === "FINAL") {
      const current = lastFinal.get(row.userId);
      const endsAt = row.endsAtUtc.getTime();
      if (!current || endsAt > current.endsAt) {
        lastFinal.set(row.userId, { points: row.points, endsAt });
      }
    }
  }

  // V2.1 — champion/constructor picks are worth bonus points once the
  // championship is decided; they count in the season total only.
  const seasonPickPoints = await loadSeasonPickPoints(
    db,
    selectedRow.seasonId,
    memberIds,
  );
  for (const [userId, points] of seasonPickPoints) {
    totals.set(userId, (totals.get(userId) ?? 0) + points);
  }

  const ranking: RankedLeagueMember[] = rankMembers(
    memberRows.map((member) => ({
      userId: member.userId,
      displayName: member.displayName,
      avatarSeed: member.avatarSeed,
      avatarColor: member.avatarColor,
      avatarVersion: member.avatarUpdatedAt?.getTime() ?? null,
      isMe: member.userId === viewerId,
      isOwner: member.userId === selectedRow.ownerId,
      totalPoints: totals.get(member.userId) ?? 0,
      lastFinalPoints: lastFinal.get(member.userId)?.points ?? 0,
      provisional: provisionalUsers.has(member.userId),
      ride: memberRide(member, driverRows, season.year),
    })),
  );

  // Last scored session of the season: the weekend shown below moves on to the
  // next Grand Prix as soon as the race is over.
  const lastScored = scoreRows
    .filter(
      (row) =>
        row.sessionStatus === "PROVISIONAL" || row.sessionStatus === "FINAL",
    )
    .reduce<(typeof scoreRows)[number] | null>(
      (last, row) =>
        !last || row.endsAtUtc.getTime() > last.endsAtUtc.getTime()
          ? row
          : last,
      null,
    );
  const race = lastScored
    ? await loadLeagueRace(db, {
        leagueId: selectedRow.id,
        sessionId: lastScored.sessionId,
        seasonId: selectedRow.seasonId,
        seasonYear: season.year,
        members: ranking.map((member) => ({
          userId: member.userId,
          displayName: member.displayName,
          avatarSeed: member.avatarSeed,
          avatarColor: member.avatarColor,
          avatarVersion: member.avatarVersion,
          isMe: member.isMe,
        })),
        now,
      })
    : null;

  const memberViews: LeagueMemberView[] = memberRows.map((member) => ({
    userId: member.userId,
    displayName: member.displayName,
    avatarSeed: member.avatarSeed,
    isMe: member.userId === viewerId,
  }));
  const memberViewByUser = new Map(
    memberViews.map((member) => [member.userId, member]),
  );

  const [teamRows, teamMemberRows, seasonSessionRows] = await Promise.all([
    db
      .select({
        id: leagueTeams.id,
        name: leagueTeams.name,
      })
      .from(leagueTeams)
      .where(eq(leagueTeams.leagueId, selectedRow.id))
      .orderBy(asc(leagueTeams.name)),
    db
      .select({
        teamId: leagueTeamMembers.teamId,
        userId: leagueTeamMembers.userId,
      })
      .from(leagueTeamMembers)
      .where(eq(leagueTeamMembers.leagueId, selectedRow.id)),
    db
      .select({
        id: sessions.id,
        status: sessions.status,
        lockAtUtc: sessions.lockAtUtc,
        endsAtUtc: sessions.endsAtUtc,
      })
      .from(sessions)
      .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
      .where(eq(grandsPrix.seasonId, selectedRow.seasonId)),
  ]);

  const membersByTeam = new Map<string, string[]>();
  for (const row of teamMemberRows) {
    const list = membersByTeam.get(row.teamId) ?? [];
    list.push(row.userId);
    membersByTeam.set(row.teamId, list);
  }

  const teamDefinitions = teamRows.map((team) => ({
    id: team.id,
    name: team.name,
    memberUserIds: membersByTeam.get(team.id) ?? [],
  }));

  const teamStandings = computeTeamStandings({
    teams: teamDefinitions,
    scores: scoreRows.map((row) => ({
      userId: row.userId,
      sessionId: row.sessionId,
      points: row.points,
      status: row.scoreStatus,
    })),
    sessions: seasonSessionRows.map((row) => ({
      id: row.id,
      order: row.endsAtUtc.getTime(),
      status: row.status,
    })),
  });

  const management = canEditLeagueTeams(seasonSessionRows, now);
  const canManageTeams =
    selectedRow.ownerId === viewerId && management.editable;
  const assignedUserIds = new Set(teamMemberRows.map((row) => row.userId));

  const teamsView: LeagueTeamsView = {
    standings: teamStandings.map((standing) => ({
      ...standing,
      members: standing.members.map((member) => ({
        ...member,
        displayName:
          memberViewByUser.get(member.userId)?.displayName ?? "Membre",
        avatarSeed: memberViewByUser.get(member.userId)?.avatarSeed ?? "?",
        isMe: member.userId === viewerId,
      })),
    })),
    teams: teamDefinitions.map((team) => ({
      id: team.id,
      name: team.name,
      memberUserIds: team.memberUserIds,
      members: team.memberUserIds
        .map((userId) => memberViewByUser.get(userId))
        .filter((member): member is LeagueMemberView => Boolean(member)),
    })),
    unassignedMembers: memberViews.filter(
      (member) => !assignedUserIds.has(member.userId),
    ),
    canManage: canManageTeams,
    manageBlockedReason:
      selectedRow.ownerId !== viewerId
        ? "NOT_OWNER"
        : management.editable
          ? null
          : "SESSION_IN_PROGRESS",
  };

  const weekend = await getWeekendView(
    viewerId,
    options.sessionType,
    now,
  );

  let memberGrids: MemberGrid[] = [];
  let selectedSession: LeaguesView["selectedSession"] = null;

  if (weekend) {
    selectedSession =
      weekend.sessions.find(
        (session) => session.type === weekend.selectedSessionType,
      ) ?? weekend.sessions[0]!;

    const predictionRows =
      memberIds.length === 0
        ? []
        : await db
            .select()
            .from(predictions)
            .where(
              and(
                inArray(predictions.userId, memberIds),
                eq(predictions.sessionId, selectedSession.id),
              ),
            );

    const predictionByUser = new Map(
      predictionRows.map((row) => [row.userId, row]),
    );

    const jokerRows =
      memberIds.length === 0
        ? []
        : await db
            .select({
              userId: seasonJokers.userId,
              type: seasonJokers.type,
            })
            .from(seasonJokers)
            .where(
              and(
                inArray(seasonJokers.userId, memberIds),
                eq(seasonJokers.usedOnSessionId, selectedSession.id),
              ),
            );

    const jokersByUser = new Map<string, (typeof jokerRows)[number]["type"][]>();
    for (const row of jokerRows) {
      const list = jokersByUser.get(row.userId) ?? [];
      list.push(row.type);
      jokersByUser.set(row.userId, list);
    }

    const driverExternalById = new Map(
      weekend.drivers.map((driver) => [driver.id, driver.externalId]),
    );

    const external = (driverId: string | null): string | null =>
      driverId ? (driverExternalById.get(driverId) ?? null) : null;

    memberGrids = memberRows.map((member) => {
      const row = predictionByUser.get(member.userId);
      const visibility = getPredictionVisibility({
        viewerId,
        ownerId: member.userId,
        viewerIsLeagueMember: true,
        revealAtUtc: new Date(selectedSession!.revealAtUtc),
        now,
      });
      const masked = row !== undefined && visibility === "MASKED";

      let picks: DraftPicks | null = null;
      if (row && visibility !== "MASKED") {
        picks = {
          p1: external(row.p1DriverId),
          p2: external(row.p2DriverId),
          p3: external(row.p3DriverId),
          p4: external(row.p4DriverId),
          p5: external(row.p5DriverId),
          p6: external(row.p6DriverId),
          p7: external(row.p7DriverId),
          p8: external(row.p8DriverId),
          p9: external(row.p9DriverId),
          p10: external(row.p10DriverId),
          pole: external(row.poleDriverId),
          fastest_lap: external(row.fastestLapDriverId),
          dnf: external(row.dnfDriverId),
        };
      }

      return {
        userId: member.userId,
        displayName: member.displayName,
        avatarSeed: member.avatarSeed,
        avatarColor: member.avatarColor,
        avatarVersion: member.avatarUpdatedAt?.getTime() ?? null,
        isMe: member.userId === viewerId,
        isOwner: member.userId === selectedRow.ownerId,
        submitted: row !== undefined,
        masked,
        picks,
        jokers: toVisibleJokers(jokersByUser.get(member.userId) ?? [], visibility),
      };
    });

    const rankByUser = new Map(
      ranking.map((entry, index) => [entry.userId, index]),
    );
    memberGrids.sort(
      (a, b) =>
        (rankByUser.get(a.userId) ?? Number.MAX_SAFE_INTEGER) -
        (rankByUser.get(b.userId) ?? Number.MAX_SAFE_INTEGER),
    );
  }

  let live: LeagueLiveView | null = null;
  const liveSession =
    weekend?.sessions.find((session) => session.status === "LIVE") ?? null;
  if (liveSession) {
    const liveView = await getLiveLeaderboardView({
      sessionId: liveSession.id,
      leagueId: selectedRow.id,
      viewerId,
      now,
    });
    live = {
      sessionId: liveSession.id,
      sessionLabel: liveSession.label,
      snapshot: liveView.ok ? liveView.snapshot : null,
      waitingReason: liveView.ok
        ? null
        : liveView.reason === "SESSION_NOT_FOUND" ||
            liveView.reason === "NO_LIVE_STATE"
          ? "NO_LIVE_STATE"
          : liveView.reason === "LEAGUE_NOT_MEMBER"
            ? "NOT_MEMBER"
            : liveView.reason,
    };
  }

  let weekendAwards: LeagueAwardView[] = [];
  if (selectedSession?.type === "RACE") {
    const awardRows = await db
      .select({
        id: leagueAwards.id,
        badgeType: leagueAwards.badgeType,
        userId: leagueAwards.userId,
        displayName: users.displayName,
        avatarSeed: users.avatarSeed,
        valueJson: leagueAwards.valueJson,
        status: leagueAwards.status,
      })
      .from(leagueAwards)
      .innerJoin(users, eq(users.id, leagueAwards.userId))
      .where(
        and(
          eq(leagueAwards.leagueId, selectedRow.id),
          eq(leagueAwards.sessionId, selectedSession.id),
        ),
      )
      .orderBy(asc(leagueAwards.badgeType), asc(users.displayName));

    weekendAwards = awardRows.map((row) => ({
      id: row.id,
      badgeType: row.badgeType,
      userId: row.userId,
      displayName: row.displayName,
      avatarSeed: row.avatarSeed,
      valueJson:
        row.valueJson && typeof row.valueJson === "object"
          ? (row.valueJson as Record<string, unknown>)
          : {},
      status: row.status,
    }));
  }

  return {
    seasonYear: season.year,
    version,
    leagues: leagueSummaries,
    selectedLeague,
    ranking,
    weekend,
    selectedSession,
    memberGrids,
    weekendAwards,
    hasProvisionalScores: provisionalUsers.size > 0,
    race,
    teams: teamsView,
    live,
  };
}
