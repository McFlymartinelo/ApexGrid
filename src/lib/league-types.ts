import type { DraftPicks } from "./grid-picks";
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
  isMe: boolean;
  isOwner: boolean;
  totalPoints: number;
  lastFinalPoints: number;
  provisional: boolean;
};

export type MemberGrid = {
  userId: string;
  displayName: string;
  avatarSeed: string;
  isMe: boolean;
  isOwner: boolean;
  submitted: boolean;
  /** True when picks exist but are withheld while the session is OPEN. */
  masked: boolean;
  /** Null while masked: the picks are not serialised at all. */
  picks: DraftPicks | null;
};

export type LeaguesView = {
  seasonYear: number;
  leagues: LeagueSummary[];
  selectedLeague: LeagueSummary | null;
  ranking: RankedLeagueMember[];
  weekend: WeekendView | null;
  selectedSession: WeekendSessionView | null;
  memberGrids: MemberGrid[];
  hasProvisionalScores: boolean;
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
