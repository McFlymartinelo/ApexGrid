import type { SessionStatus } from "./domain";

/**
 * V2 Lot B §3.2 — pure league-team rules.
 *
 * A team's season score is the **average** of all its members' points, in
 * integer tenths. Members without a grid simply contribute 0, which keeps a
 * team of 1, 2 or 3 members comparable without a "reserve driver".
 */

export type TeamScoreStatus = "PROVISIONAL" | "FINAL";

export type TeamPointRow = {
  userId: string;
  points: number;
  status: TeamScoreStatus;
};

export type TeamScoreRow = TeamPointRow & {
  sessionId: string;
};

export type TeamSessionRow = {
  id: string;
  /** Chronological order (session end timestamp works). */
  order: number;
  status: SessionStatus | "LIVE";
};

export type TeamDefinition = {
  id: string;
  name: string;
  memberUserIds: readonly string[];
};

export type TeamMemberStanding = {
  userId: string;
  points: number;
  sessions: number;
};

export type TeamStanding = {
  teamId: string;
  name: string;
  memberCount: number;
  totalPoints: number;
  /** Average × 10, rounded once (integer arithmetic). */
  averageTenths: number;
  /** "12,3" — ready for the French UI. */
  averageOneDecimal: string;
  /** Sum of the team's points on the most recent FINAL session. */
  lastFinalPoints: number;
  members: TeamMemberStanding[];
  rank: number;
};

function isCounted(score: TeamPointRow): boolean {
  return score.status === "PROVISIONAL" || score.status === "FINAL";
}

export function computeTeamStandings(input: {
  teams: readonly TeamDefinition[];
  scores: readonly TeamScoreRow[];
  sessions: readonly TeamSessionRow[];
}): TeamStanding[] {
  const scoresByUser = new Map<string, TeamScoreRow[]>();
  for (const score of input.scores) {
    if (!isCounted(score)) continue;
    const list = scoresByUser.get(score.userId) ?? [];
    list.push(score);
    scoresByUser.set(score.userId, list);
  }

  let lastFinalSession: TeamSessionRow | null = null;
  for (const session of input.sessions) {
    if (session.status !== "FINAL") continue;
    if (!lastFinalSession || session.order > lastFinalSession.order) {
      lastFinalSession = session;
    }
  }

  const standings = input.teams.map((team) => {
    const memberIds = [...new Set(team.memberUserIds)];
    const members: TeamMemberStanding[] = [];
    let totalPoints = 0;
    let lastFinalPoints = 0;

    for (const userId of memberIds) {
      const userScores = scoresByUser.get(userId) ?? [];
      let points = 0;
      let lastFinal = 0;
      const sessions = new Set<string>();

      for (const score of userScores) {
        points += score.points;
        sessions.add(score.sessionId);
        if (
          score.status === "FINAL" &&
          lastFinalSession &&
          score.sessionId === lastFinalSession.id
        ) {
          lastFinal += score.points;
        }
      }

      totalPoints += points;
      lastFinalPoints += lastFinal;
      members.push({ userId, points, sessions: sessions.size });
    }

    const memberCount = memberIds.length;
    const averageTenths =
      memberCount > 0 ? Math.round((totalPoints * 10) / memberCount) : 0;

    return {
      teamId: team.id,
      name: team.name,
      memberCount,
      totalPoints,
      averageTenths,
      averageOneDecimal: (averageTenths / 10).toFixed(1).replace(".", ","),
      lastFinalPoints,
      members,
    };
  });

  standings.sort(
    (a, b) =>
      b.averageTenths - a.averageTenths ||
      b.lastFinalPoints - a.lastFinalPoints ||
      a.name.localeCompare(b.name, "fr", { sensitivity: "base" }) ||
      a.teamId.localeCompare(b.teamId),
  );

  return standings.map((standing, index) => ({ ...standing, rank: index + 1 }));
}

/** Individual season totals, used by the auto-balance preview. */
export function computeMemberTotals(
  scores: readonly TeamPointRow[],
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const score of scores) {
    if (!isCounted(score)) continue;
    totals.set(score.userId, (totals.get(score.userId) ?? 0) + score.points);
  }
  return totals;
}

export type BalanceCandidate = {
  userId: string;
  displayName: string;
  points: number;
};

/**
 * §3.2 — best with worst, second best with second worst, etc. An odd number of
 * players leaves the median player alone (teams of 1 are valid).
 */
export function buildBalancedTeams(
  members: readonly BalanceCandidate[],
): string[][] {
  const sorted = [...members].sort(
    (a, b) =>
      b.points - a.points ||
      a.displayName.localeCompare(b.displayName, "fr", {
        sensitivity: "base",
      }) ||
      a.userId.localeCompare(b.userId),
  );

  const groups: string[][] = [];
  const pairCount = Math.floor(sorted.length / 2);

  for (let index = 0; index < pairCount; index += 1) {
    groups.push([
      sorted[index]!.userId,
      sorted[sorted.length - 1 - index]!.userId,
    ]);
  }
  if (sorted.length % 2 === 1) {
    groups.push([sorted[pairCount]!.userId]);
  }

  return groups;
}

/* -------------------------------------------------------------------------- */
/* Management window                                                          */
/* -------------------------------------------------------------------------- */

export type TeamManagementSession = {
  status: SessionStatus | "LIVE";
  lockAtUtc: Date;
};

export type TeamManagementCheck =
  | { editable: true }
  | {
      editable: false;
      reason: "SESSION_IN_PROGRESS";
      sessionStatus: SessionStatus | "LIVE";
    };

/**
 * §3.2 — teams are frozen while a session is in progress. A future session
 * that is still LOCKED only because its odds are not published yet does **not**
 * block: otherwise the feature would be permanently disabled, since every new
 * session starts LOCKED.
 */
export function canEditLeagueTeams(
  sessions: readonly TeamManagementSession[],
  now: Date,
): TeamManagementCheck {
  const current = now.getTime();

  for (const session of sessions) {
    if (session.status === "LIVE" || session.status === "PROVISIONAL") {
      return {
        editable: false,
        reason: "SESSION_IN_PROGRESS",
        sessionStatus: session.status,
      };
    }
    if (
      (session.status === "OPEN" || session.status === "LOCKED") &&
      session.lockAtUtc.getTime() <= current
    ) {
      return {
        editable: false,
        reason: "SESSION_IN_PROGRESS",
        sessionStatus: session.status,
      };
    }
  }

  return { editable: true };
}

/* -------------------------------------------------------------------------- */
/* Draft validation                                                           */
/* -------------------------------------------------------------------------- */

export type TeamDraft = {
  id?: string;
  name: string;
  memberUserIds: string[];
};

export type TeamDraftReason =
  | "EMPTY_NAME"
  | "DUPLICATE_NAME"
  | "NO_MEMBERS"
  | "TOO_MANY_MEMBERS"
  | "UNKNOWN_MEMBER"
  | "MEMBER_IN_TWO_TEAMS"
  | "DUPLICATE_TEAM"
  | "TOO_MANY_TEAMS";

export type TeamDraftValidation =
  | { ok: true; teams: TeamDraft[] }
  | { ok: false; reason: TeamDraftReason; message: string };

export function validateTeamDraft(input: {
  teams: readonly TeamDraft[];
  leagueMemberIds: ReadonlySet<string>;
}): TeamDraftValidation {
  if (input.teams.length > 50) {
    return {
      ok: false,
      reason: "TOO_MANY_TEAMS",
      message: "50 équipes maximum par ligue.",
    };
  }

  const names = new Set<string>();
  const teamIds = new Set<string>();
  const assigned = new Set<string>();
  const teams: TeamDraft[] = [];

  for (const draft of input.teams) {
    const name = draft.name.trim();
    if (name.length === 0 || name.length > 48) {
      return {
        ok: false,
        reason: "EMPTY_NAME",
        message: "Le nom d'une équipe doit contenir 1 à 48 caractères.",
      };
    }
    const key = name.toLocaleLowerCase("fr");
    if (names.has(key)) {
      return {
        ok: false,
        reason: "DUPLICATE_NAME",
        message: `Deux équipes portent le nom « ${name} ».`,
      };
    }
    names.add(key);

    if (draft.id) {
      if (teamIds.has(draft.id)) {
        return {
          ok: false,
          reason: "DUPLICATE_TEAM",
          message: "Une équipe apparaît deux fois.",
        };
      }
      teamIds.add(draft.id);
    }

    const memberUserIds = [...new Set(draft.memberUserIds)];
    if (memberUserIds.length === 0) {
      return {
        ok: false,
        reason: "NO_MEMBERS",
        message: `L'équipe « ${name} » n'a aucun membre.`,
      };
    }
    if (memberUserIds.length > 3) {
      return {
        ok: false,
        reason: "TOO_MANY_MEMBERS",
        message: `L'équipe « ${name} » dépasse 3 membres.`,
      };
    }

    for (const userId of memberUserIds) {
      if (!input.leagueMemberIds.has(userId)) {
        return {
          ok: false,
          reason: "UNKNOWN_MEMBER",
          message: "Un membre sélectionné n'appartient pas à la ligue.",
        };
      }
      if (assigned.has(userId)) {
        return {
          ok: false,
          reason: "MEMBER_IN_TWO_TEAMS",
          message: "Un membre ne peut appartenir qu'à une seule équipe.",
        };
      }
      assigned.add(userId);
    }

    teams.push({
      ...(draft.id ? { id: draft.id } : {}),
      name,
      memberUserIds,
    });
  }

  return { ok: true, teams };
}
