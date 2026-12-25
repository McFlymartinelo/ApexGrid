import type { BadgeType } from "./badges";
import type { DraftPicks } from "./grid-picks";
import type { JokerType } from "./jokers";
import type { LeagueRace } from "./league-race";
import type { MemberRide } from "./member-ride";
import type { LiveLeaderboardSnapshot } from "./live/view";
import type { TeamDraftReason, TeamStanding } from "./teams";
import type { WeekendSessionView, WeekendView } from "./weekend-types";

export type LeagueSummary = {
  id: string;
  name: string;
  inviteCode: string;
  isOwner: boolean;
};

export type RankedLeagueMember = {
  userId: string;
  displayName: string;
  avatarSeed: string;
  avatarColor?: string | null;
  avatarVersion?: number | null;
  isMe: boolean;
  isOwner: boolean;
  totalPoints: number;
  lastFinalPoints: number;
  provisional: boolean;
  /** Favourite team and driver; null when none is set. */
  ride: MemberRide | null;
};

export type MemberGrid = {
  userId: string;
  displayName: string;
  avatarSeed: string;
  avatarColor?: string | null;
  avatarVersion?: number | null;
  isMe: boolean;
  isOwner: boolean;
  submitted: boolean;
  /** True when picks exist but are withheld while the session is OPEN. */
  masked: boolean;
  /** Null while masked: the picks are not serialised at all. */
  picks: DraftPicks | null;
  /** Jokers used on this session. Null while masked (fields absent). */
  jokers: JokerType[] | null;
};

export type LeagueAwardView = {
  id: string;
  badgeType: BadgeType;
  userId: string;
  displayName: string;
  avatarSeed: string;
  valueJson: Record<string, unknown>;
  status: "PROVISIONAL" | "FINAL";
};

export type LeagueMemberView = {
  userId: string;
  displayName: string;
  avatarSeed: string;
  isMe: boolean;
};

export type LeagueTeamView = {
  id: string;
  name: string;
  memberUserIds: string[];
  members: LeagueMemberView[];
};

export type LeagueTeamMemberStandingView = TeamStanding["members"][number] & {
  displayName: string;
  avatarSeed: string;
  isMe: boolean;
};

export type LeagueTeamStandingView = Omit<TeamStanding, "members"> & {
  members: LeagueTeamMemberStandingView[];
};

export type LeagueTeamsView = {
  standings: LeagueTeamStandingView[];
  teams: LeagueTeamView[];
  unassignedMembers: LeagueMemberView[];
  canManage: boolean;
  manageBlockedReason: "NOT_OWNER" | "SESSION_IN_PROGRESS" | null;
};

export type LeagueLiveView = {
  sessionId: string;
  sessionLabel: string;
  snapshot: LiveLeaderboardSnapshot | null;
  waitingReason:
    | "NO_LIVE_STATE"
    | "NOT_REVEALED"
    | "NOT_MEMBER"
    | "NOT_LIVE_SESSION"
    | null;
};

export type LeaguesView = {
  seasonYear: number;
  /** Fingerprint of the data, see `getSeasonVersion`. */
  version: string;
  leagues: LeagueSummary[];
  selectedLeague: LeagueSummary | null;
  ranking: RankedLeagueMember[];
  weekend: WeekendView | null;
  selectedSession: WeekendSessionView | null;
  memberGrids: MemberGrid[];
  weekendAwards: LeagueAwardView[];
  hasProvisionalScores: boolean;
  /** Last scored session, null with fewer than two scored members. */
  race: LeagueRace | null;
  /** V2 Lot B — team standings and management state. */
  teams: LeagueTeamsView | null;
  /** V2 Lot C — live leaderboard of the weekend, if a session is LIVE. */
  live: LeagueLiveView | null;
};

export type LeagueActionError =
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "NO_ACTIVE_SEASON"
  | "RATE_LIMITED"
  | "INVALID_CODE"
  | "INTERNAL";

export type LeagueActionResult =
  | { ok: true; leagueId: string; inviteCode?: string }
  | { ok: false; error: LeagueActionError; retryAfterSeconds?: number };

export type LeagueTeamsActionError =
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "LEAGUE_NOT_FOUND"
  | "NOT_OWNER"
  | "SESSION_IN_PROGRESS"
  | "UNKNOWN_TEAM"
  | "RATE_LIMITED"
  | "INTERNAL"
  | TeamDraftReason;

export type LeagueTeamsActionResult =
  | { ok: true; message: string }
  | {
      ok: false;
      error: LeagueTeamsActionError;
      message?: string;
      retryAfterSeconds?: number;
    };

export type TeamsBalanceProposal = {
  name: string;
  memberUserIds: string[];
  members: {
    userId: string;
    displayName: string;
    avatarSeed: string;
    points: number;
  }[];
};

export type TeamsBalanceResult =
  | { ok: true; proposals: TeamsBalanceProposal[] }
  | {
      ok: false;
      error: LeagueTeamsActionError;
      message?: string;
      retryAfterSeconds?: number;
    };
