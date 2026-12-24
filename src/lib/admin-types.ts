import type { SessionStatus, SessionType } from "./domain";
import type { WeekendDriver, WeekendOdds } from "./weekend-types";

export type AdminSessionOption = {
  id: string;
  grandPrixId: string;
  grandPrixName: string;
  round: number;
  type: SessionType;
  status: SessionStatus;
  effectiveStatus: SessionStatus;
  oddsPublished: boolean;
  startsAtUtc: string;
  lockAtUtc: string;
};

export type AdminResultView = {
  source: "JOLPICA" | "OPENF1" | "MANUAL";
  hash: string;
  fetchedAtIso: string;
  podium: [string | null, string | null, string | null];
  pole: string | null;
  fastestLap: string | null;
  dnf: string[];
  /** V2 Lot A — resolved Safety Car of the race, when known. */
  events: {
    safetyCarDeployed: boolean | null;
    source: "OPENF1" | "MANUAL";
  } | null;
};

export type AdminPaddockDuelView = {
  driverAExternalId: string;
  driverBExternalId: string;
  teamName: string;
};

export type AdminCircuitInsightsView = {
  lastWinners: {
    year: number;
    round: number | null;
    raceName: string;
    driverName: string;
    teamName: string | null;
  }[];
  safetyCarRatePct: number | null;
  gridPenalties: { driverExternalId: string; label: string }[];
};

export type AdminPaddockView = {
  duel: AdminPaddockDuelView | null;
  /** True while the session is LOCKED and the odds are not published. */
  editable: boolean;
  circuitKey: string | null;
  insights: AdminCircuitInsightsView | null;
};

export type AdminOddsRow = {
  driver: WeekendDriver;
  odds: WeekendOdds | null;
};

export type AdminView = {
  seasonYear: number;
  sessions: AdminSessionOption[];
  selected: AdminSessionOption;
  drivers: WeekendDriver[];
  oddsRows: AdminOddsRow[];
  result: AdminResultView | null;
  scoreCount: number;
  paddock: AdminPaddockView;
};

export type AdminActionError =
  | "UNAUTHORIZED"
  | "INVALID_INPUT"
  | "SESSION_NOT_FOUND"
  | "ODDS_PUBLISHED"
  | "MISSING_ODDS"
  | "NO_STANDINGS"
  | "INCOMPLETE"
  | "NO_RESULT"
  | "SESSION_FINAL"
  | "SESSION_HAS_RESULT"
  | "INTERNAL";

export type AdminActionResult =
  | { ok: true; message: string }
  | { ok: false; error: AdminActionError; message?: string };
