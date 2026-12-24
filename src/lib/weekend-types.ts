import type {
  BetKey,
  ExtraSessionType,
  PaddockDnfBucket,
  SessionStatus,
  SessionType,
} from "./domain";
import type { ClassificationCategory } from "./classification";
import type { DraftPicks } from "./grid-picks";
import type { JokerActionError, JokerType, JokerUiState } from "./jokers";
import type { PredictionWriteReason } from "./prediction-write";
import type { PracticeResultRowJson } from "./practice-types";
import type {
  CircuitBriefingView,
  SessionAnalysisView,
} from "./race-intelligence/types";
import type {
  DriverOdds,
  PotentialScore,
  ScoreBreakdownLine,
} from "./scoring";

export type WeekendDriver = {
  /** Internal UUID, used server-side to map stored picks. */
  id: string;
  externalId: string;
  code: string;
  number: number | null;
  fullName: string;
  teamName: string;
  teamColorHex: string;
  /** Official F1 media headshot (OpenF1), null when unavailable. */
  headshotUrl: string | null;
  isActive: boolean;
};

export type WeekendOdds = DriverOdds;

export type SessionScoreView = {
  status: "PROVISIONAL" | "FINAL";
  total: number;
  complete: boolean;
  lines: ScoreBreakdownLine[];
  /** 1 = legacy V1 breakdown, 2 = V1.5 chain with jokers/streak detail. */
  version: number;
  subtotal: number;
  jokers: { drsDouble: boolean; dnfShield: boolean } | null;
  streak: { races: number; percentage: number } | null;
};

export type SessionAdjustmentView = {
  oldPoints: number;
  newPoints: number;
  delta: number;
  reason: "RESULT_CHANGE" | "STREAK_CASCADE" | "ADMIN_REOPEN";
  createdAtUtc: string;
};

export type PaddockDuelView = {
  driverAExternalId: string;
  driverBExternalId: string;
  teamName: string;
};

export type PaddockPickView = {
  duelDriverExternalId: string | null;
  safetyCarDeployed: boolean | null;
  dnfBucket: PaddockDnfBucket | null;
  updatedAtUtc: string | null;
};

export type PaddockDistributionView = {
  /** Number of players who answered at least one question. */
  answered: number;
  duel: { driverExternalId: string; count: number }[];
  safetyCar: { deployed: boolean; count: number }[];
  dnfBucket: { bucket: PaddockDnfBucket; count: number }[];
};

export type CircuitInsightsView = {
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

export type WeekendPaddockView = {
  duel: PaddockDuelView | null;
  pick: PaddockPickView | null;
  /** Server-side lock state, identical to the grid. */
  canEdit: boolean;
  /** False until `reveal_at_utc`: other players' answers are not exposed. */
  revealed: boolean;
  distribution: PaddockDistributionView | null;
  insights: CircuitInsightsView | null;
};

export type WeekendOfficialResultEntry = {
  position: number | null;
  driver: WeekendDriver;
  category: ClassificationCategory;
  lapsCompleted: number | null;
};

export type WeekendOfficialResultView = {
  podium: { position: 1 | 2 | 3; driver: WeekendDriver }[];
  poleDriver: WeekendDriver | null;
  fastestLapDriver: WeekendDriver | null;
  nonFinishers: WeekendDriver[];
  /** Official order; unclassified drivers come last. */
  classification: WeekendOfficialResultEntry[];
};

export type WeekendSessionView = {
  id: string;
  type: SessionType;
  label: string;
  startsAtUtc: string;
  endsAtUtc: string;
  lockAtUtc: string;
  /** Instant when the pole pick is frozen, null without a pole bet. */
  poleLockAtUtc: string | null;
  /** V1.5 §1.3 — instant when other members may see the grid and jokers. */
  revealAtUtc: string;
  /** Effective status derived from the stored one and the clock. */
  status: SessionStatus;
  storedStatus: SessionStatus;
  oddsPublished: boolean;
  availableBets: readonly BetKey[];
  odds: WeekendOdds[];
  prediction: DraftPicks | null;
  potential: PotentialScore;
  score: SessionScoreView | null;
  /** Official classification, revealed with the score (PROVISIONAL/FINAL). */
  officialResult: WeekendOfficialResultView | null;
  /** Last FIA/admin recalculation affecting this viewer and session. */
  adjustment: SessionAdjustmentView | null;
  canEdit: boolean;
  /** V2 Lot A — Paddock questions, RACE only. */
  paddock: WeekendPaddockView | null;
  /** V3 — post-race OpenF1/Jolpica analysis, null when not enriched yet. */
  analysis: SessionAnalysisView | null;
};

export type WeekendGrandPrix = {
  id: string;
  round: number;
  name: string;
  circuitName: string;
  circuitExternalId: string | null;
  country: string;
  timezone: string;
  startsAtUtc: string;
  endsAtUtc: string;
};

/** Read-only weekend session: free practice or sprint shootout. */
export type WeekendExtraSessionView = {
  type: ExtraSessionType;
  startsAtUtc: string;
  endsAtUtc: string;
  /** Classification, null until the session has run and been synced. */
  result: WeekendPracticeResultView | null;
};

export type WeekendPracticeResultView = {
  sessionKey: number;
  fetchedAtUtc: string;
  rows: WeekendPracticeRow[];
};

export type WeekendPracticeRow = PracticeResultRowJson & {
  headshotUrl: string | null;
};

export type WeekendJokerView = {
  type: JokerType;
  state: JokerUiState;
  allowedHere: boolean;
  activatable: boolean;
  cancelable: boolean;
  usedOnSessionId: string | null;
  usedOnSessionLabel: string | null;
  usedOnGrandPrixName: string | null;
  activatedAtUtc: string | null;
  lateSwapOpen: boolean;
  /** Human-readable late-swap audit, e.g. "P3 · LEC → HAM". */
  lateSwapDetail: string | null;
  /** Race only: closure of the late-swap window (start − 5 min). */
  lateSwapCloseAtUtc: string | null;
  reason: JokerActionError | null;
};

export type WeekendStreakView = {
  /** Consecutive GPs before the weekend's race. */
  races: number;
  /** 100, 110, 120 or 130. */
  percentage: number;
  grandPrixId: string;
};

export type WeekendView = {
  grandPrix: WeekendGrandPrix;
  seasonYear: number;
  /** Fingerprint of the data, see `getSeasonVersion`. */
  version: string;
  totalRounds: number;
  drivers: WeekendDriver[];
  sessions: WeekendSessionView[];
  /** Free practices and sprint shootout, shown as information only. */
  extraSessions: WeekendExtraSessionView[];
  selectedSessionType: SessionType;
  /** Seasonal jokers of the viewer, with their state for the current GP. */
  jokers: WeekendJokerView[];
  /** Streak applying to this weekend's race. */
  streak: WeekendStreakView | null;
  /** V3 — circuit profile built from the last editions (may be null). */
  briefing: CircuitBriefingView | null;
  /** V3 — surfaces the briefing even when the selected session is not RACE. */
  circuitInsights: CircuitInsightsView;
};

export type SavePredictionInput = {
  sessionId: string;
  picks: DraftPicks;
};

export type SavePredictionError =
  | "UNAUTHENTICATED"
  | "INVALID_INPUT"
  | "SESSION_NOT_FOUND"
  | "INTERNAL"
  | PredictionWriteReason;

export type SavePredictionResult =
  | { ok: true; savedAtUtc: string }
  | { ok: false; error: SavePredictionError };
