import type { BetKey, SessionStatus, SessionType } from "./domain";
import type { DraftPicks } from "./grid-picks";
import type { PredictionWriteReason } from "./prediction-write";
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
  isActive: boolean;
};

export type WeekendOdds = DriverOdds;

export type SessionScoreView = {
  status: "PROVISIONAL" | "FINAL";
  total: number;
  complete: boolean;
  lines: ScoreBreakdownLine[];
};

export type WeekendSessionView = {
  id: string;
  type: SessionType;
  label: string;
  startsAtUtc: string;
  endsAtUtc: string;
  lockAtUtc: string;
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
  canEdit: boolean;
};

export type WeekendGrandPrix = {
  id: string;
  round: number;
  name: string;
  circuitName: string;
  country: string;
  timezone: string;
  startsAtUtc: string;
  endsAtUtc: string;
};

export type WeekendView = {
  grandPrix: WeekendGrandPrix;
  seasonYear: number;
  totalRounds: number;
  drivers: WeekendDriver[];
  sessions: WeekendSessionView[];
  selectedSessionType: SessionType;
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
