/**
 * Frozen business vocabulary shared by the UI and the future engine.
 * The rules themselves (scoring, classification, odds) land in Phase 2.
 */

/** In weekend order; without a sprint: qualifying, then race. */
export const SESSION_TYPES = [
  "SPRINT_QUALIFYING",
  "SPRINT",
  "QUALIFYING",
  "RACE",
] as const;
export type SessionType = (typeof SESSION_TYPES)[number];

/** Timed sessions: a top 3 to predict, no pole, retirement or fastest lap. */
export function isQualifyingSession(type: SessionType): boolean {
  return type === "QUALIFYING" || type === "SPRINT_QUALIFYING";
}

export const SESSION_STATUSES = [
  "OPEN",
  "LOCKED",
  "LIVE",
  "PROVISIONAL",
  "FINAL",
] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

/** Ordered race positions: P1–P10. */
export const POSITION_BETS = [
  "p1",
  "p2",
  "p3",
  "p4",
  "p5",
  "p6",
  "p7",
  "p8",
  "p9",
  "p10",
] as const;
export type PositionBet = (typeof POSITION_BETS)[number];

export const PODIUM_BETS = ["p1", "p2", "p3"] as const;
export type PodiumBet = (typeof PODIUM_BETS)[number];

export const BET_KEYS = [
  "p1",
  "p2",
  "p3",
  "p4",
  "p5",
  "p6",
  "p7",
  "p8",
  "p9",
  "p10",
  "pole",
  "fastest_lap",
  "dnf",
] as const;
export type BetKey = (typeof BET_KEYS)[number];

/**
 * V2 Lot A — Paddock questions. They live in `paddock_picks`, not in
 * `predictions`, so they are intentionally excluded from `BET_KEYS`.
 */
export const PADDOCK_BET_KEYS = [
  "PADDOCK_DUEL",
  "PADDOCK_SAFETY_CAR",
  "PADDOCK_DNF_BUCKET",
] as const;
export type PaddockBetKey = (typeof PADDOCK_BET_KEYS)[number];

export function isPaddockBetKey(value: string): value is PaddockBetKey {
  return (PADDOCK_BET_KEYS as readonly string[]).includes(value);
}

/** V2 Lot A §2.2 — DNF buckets. */
export const PADDOCK_DNF_BUCKETS = ["0_1", "2_3", "4_PLUS"] as const;
export type PaddockDnfBucket = (typeof PADDOCK_DNF_BUCKETS)[number];

/**
 * V2 Lot A §2.3 — a correct Paddock choice is worth `10 + rarity bonus`
 * (bonus 0–10), i.e. 10 to 20 points.
 */
export const PADDOCK_CONSTANTS = {
  BASE_POINTS: 10,
  MAX_RARITY_BONUS: 10,
} as const;

/**
 * §2.2 — Available bets per session type.
 * QUALIFYING and SPRINT_QUALIFYING: top 3 only.
 * SPRINT: top 10 + pole (shootout P1) + DNF, never fastest lap.
 * RACE: top 10 + every fact bet.
 */
export const SESSION_BETS: Record<SessionType, readonly BetKey[]> = {
  SPRINT_QUALIFYING: ["p1", "p2", "p3"],
  QUALIFYING: ["p1", "p2", "p3"],
  SPRINT: [
    "p1",
    "p2",
    "p3",
    "p4",
    "p5",
    "p6",
    "p7",
    "p8",
    "p9",
    "p10",
    "pole",
    "dnf",
  ],
  RACE: [
    "p1",
    "p2",
    "p3",
    "p4",
    "p5",
    "p6",
    "p7",
    "p8",
    "p9",
    "p10",
    "pole",
    "fastest_lap",
    "dnf",
  ],
};

/** Number of ordered positions expected for each session type. */
export function requiredPositionCount(sessionType: SessionType): number {
  return isQualifyingSession(sessionType) ? 3 : 10;
}

export function requiredPositionBets(
  sessionType: SessionType,
): readonly PositionBet[] {
  return POSITION_BETS.slice(0, requiredPositionCount(sessionType));
}

export const SESSION_LABELS: Record<SessionType, string> = {
  SPRINT_QUALIFYING: "Qualifications sprint",
  QUALIFYING: "Qualifications",
  SPRINT: "Course Sprint",
  RACE: "Course Principale",
};

export const SESSION_SHORT_LABELS: Record<SessionType, string> = {
  SPRINT_QUALIFYING: "Q. Sprint",
  QUALIFYING: "Qualifs",
  SPRINT: "Sprint",
  RACE: "Course",
};

/**
 * Timed sessions whose OpenF1 classification is stored on the Grand Prix.
 * Free practices are read-only information. Sprint qualifying is also a real
 * session with its own grid: its entry here only carries the lap times.
 */
export const EXTRA_SESSION_TYPES = [
  "FP1",
  "FP2",
  "FP3",
  "SPRINT_QUALIFYING",
] as const;
export type ExtraSessionType = (typeof EXTRA_SESSION_TYPES)[number];

export const EXTRA_SESSION_LABELS: Record<ExtraSessionType, string> = {
  FP1: "Essais libres 1",
  FP2: "Essais libres 2",
  FP3: "Essais libres 3",
  SPRINT_QUALIFYING: "Qualifications sprint",
};

export const EXTRA_SESSION_SHORT_LABELS: Record<ExtraSessionType, string> = {
  FP1: "EL1",
  FP2: "EL2",
  FP3: "EL3",
  SPRINT_QUALIFYING: "QS",
};

/** User-facing lock rule and pole reference (§2.2). */
export const SESSION_RULES: Record<
  SessionType,
  { lockRule: string; resultReference: string; poleReference: string }
> = {
  SPRINT_QUALIFYING: {
    lockRule: "Verrouillage au début des qualifications sprint",
    resultReference: "Classement officiel des qualifications sprint",
    poleReference: "P1 des qualifications sprint",
  },
  QUALIFYING: {
    lockRule: "Verrouillage au début des qualifications",
    resultReference: "Classement officiel des qualifications",
    poleReference: "P1 des qualifications",
  },
  SPRINT: {
    lockRule: "Verrouillage au départ du sprint, pole au début des qualifications sprint",
    resultReference: "Classement de la course sprint",
    poleReference: "P1 des qualifications sprint",
  },
  RACE: {
    lockRule: "Verrouillage au départ de la course, pole au début des qualifications",
    resultReference: "Classement officiel de la course",
    poleReference: "P1 des qualifications",
  },
};

export const BET_LABELS: Record<BetKey, string> = {
  p1: "Position P1",
  p2: "Position P2",
  p3: "Position P3",
  p4: "Position P4",
  p5: "Position P5",
  p6: "Position P6",
  p7: "Position P7",
  p8: "Position P8",
  p9: "Position P9",
  p10: "Position P10",
  pole: "Pole",
  fastest_lap: "Meilleur tour",
  dnf: "Abandon (DNF)",
};

export function isBetAvailable(sessionType: SessionType, bet: BetKey) {
  return SESSION_BETS[sessionType].includes(bet);
}

/** Bets that must always be filled for a valid prediction (podium). */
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

/**
 * RACE/SPRINT require the full Top 10; QUALIFYING only the podium.
 */
export function missingRequiredBets(
  sessionType: SessionType,
  picks: PartialPicks,
): BetKey[] {
  return requiredPositionBets(sessionType).filter((bet) => !picks[bet]);
}

/** §4 — Scoring constants (integer arithmetic only). */
export const SCORING_CONSTANTS = {
  BASE_PODIUM_POINTS: 25,
  /** P4–P10 (points zone) base. */
  BASE_TOP10_POINTS: 15,
  BASE_POLE_POINTS: 15,
  BASE_FASTEST_LAP_POINTS: 15,
  BASE_DNF_POINTS: 20,
} as const;

export const SCORING_PERCENTAGES = {
  PODIUM_EXACT: 125,
  PODIUM_OTHER_POSITION: 60,
  /** Podium pick whose driver finished P4–P10. */
  PODIUM_TOP10_CONSOLATION: 25,
  /** P4–P10 exact position. */
  TOP10_EXACT: 125,
  /** P4–P10 driver in the top 10 at another position (±1…±6). */
  TOP10_OTHER_POSITION: 50,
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
