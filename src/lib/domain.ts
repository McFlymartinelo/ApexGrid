/**
 * Frozen business vocabulary shared by the UI and the future engine.
 * The rules themselves (scoring, classification, odds) land in Phase 2.
 */

export const SESSION_TYPES = ["QUALIFYING", "SPRINT", "RACE"] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

export const SESSION_STATUSES = [
  "OPEN",
  "LOCKED",
  "PROVISIONAL",
  "FINAL",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const BET_KEYS = [
  "p1",
  "p2",
  "p3",
  "pole",
  "fastest_lap",
  "dnf",
] as const;
export type BetKey = (typeof BET_KEYS)[number];

/**
 * §2.2 — Available bets per session type.
 * QUALIFYING: top 3 only.
 * SPRINT: top 3 + pole (shootout P1) + DNF, never fastest lap.
 * RACE: every bet.
 */
export const SESSION_BETS: Record<SessionType, readonly BetKey[]> = {
  QUALIFYING: ["p1", "p2", "p3"],
  SPRINT: ["p1", "p2", "p3", "pole", "dnf"],
  RACE: ["p1", "p2", "p3", "pole", "fastest_lap", "dnf"],
};

export const SESSION_LABELS: Record<SessionType, string> = {
  QUALIFYING: "Qualifications",
  SPRINT: "Course Sprint",
  RACE: "Course Principale",
};

/** User-facing lock rule and pole reference (§2.2). */
export const SESSION_RULES: Record<
  SessionType,
  { lockRule: string; resultReference: string; poleReference: string }
> = {
  QUALIFYING: {
    lockRule: "Verrouillage au début des qualifications",
    resultReference: "Classement officiel des qualifications",
    poleReference: "P1 des qualifications",
  },
  SPRINT: {
    lockRule: "Verrouillage au début de la qualification sprint (shootout)",
    resultReference: "Classement de la course sprint",
    poleReference: "P1 du sprint shootout",
  },
  RACE: {
    lockRule: "Verrouillage au début des qualifications du week-end",
    resultReference: "Classement officiel de la course",
    poleReference: "P1 des qualifications",
  },
};

export const BET_LABELS: Record<BetKey, string> = {
  p1: "Position P1",
  p2: "Position P2",
  p3: "Position P3",
  pole: "Pole",
  fastest_lap: "Meilleur tour",
  dnf: "Abandon (DNF)",
};

export function isBetAvailable(sessionType: SessionType, bet: BetKey) {
  return SESSION_BETS[sessionType].includes(bet);
}

/** Bets that must always be filled for a valid prediction (top 3). */
export const REQUIRED_BETS: readonly BetKey[] = ["p1", "p2", "p3"];

export type PartialPicks = Partial<
  Record<BetKey, string | null | undefined>
>;

/**
 * Bets sent with a value while unavailable for the session type (§2.2).
 * The server rejects such payloads; unavailable fields must be null.
 */
export function invalidBetsForSession(
  sessionType: SessionType,
  picks: PartialPicks,
): BetKey[] {
  return BET_KEYS.filter(
    (bet) => picks[bet] != null && !SESSION_BETS[sessionType].includes(bet),
  );
}

export function missingRequiredBets(picks: PartialPicks): BetKey[] {
  return REQUIRED_BETS.filter((bet) => !picks[bet]);
}

/** §4 — Scoring constants (integer arithmetic only). */
export const SCORING_CONSTANTS = {
  BASE_PODIUM_POINTS: 25,
  BASE_POLE_POINTS: 15,
  BASE_FASTEST_LAP_POINTS: 15,
  BASE_DNF_POINTS: 20,
} as const;

export const SCORING_PERCENTAGES = {
  PODIUM_EXACT: 125,
  PODIUM_OTHER_POSITION: 60,
  POLE: 100,
  FASTEST_LAP: 100,
  DNF: 100,
  /** V1.5 §1.1 step 3 — DNF shield: 50 % of the podium base on a podium DNF. */
  DNF_SHIELD: 50,
} as const;

/** V1.5 §1.4 — streak multiplier applied to the race only, before rounding. */
export const STREAK_PERCENTAGES = {
  BASE: 100,
  TIER_3: 110,
  TIER_4: 120,
  TIER_5: 130,
} as const;

export type StreakPercentage =
  (typeof STREAK_PERCENTAGES)[keyof typeof STREAK_PERCENTAGES];

/** §2.3 — Odds are bounded and stored as numeric strings in the database. */
export const ODDS_MIN_CENTS = 125;
export const ODDS_MAX_CENTS = 1500;
export const ODDS_MIN = 1.25;
export const ODDS_MAX = 15;
