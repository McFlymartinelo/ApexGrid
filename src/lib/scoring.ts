import type { OfficialSessionResult } from "./classification";
import {
  SESSION_BETS,
  SCORING_CONSTANTS,
  SCORING_PERCENTAGES,
  STREAK_PERCENTAGES,
  type BetKey,
  type SessionType,
} from "./domain";
import { parseOddToCents } from "./odds";
import { streakMultiplierPct } from "./streak";

/* -------------------------------------------------------------------------- */
/* Public types                                                               */
/* -------------------------------------------------------------------------- */

export type PredictionPicks = {
  p1: string | null;
  p2: string | null;
  p3: string | null;
  pole: string | null;
  fastest_lap: string | null;
  dnf: string | null;
};

export type DriverOdds = {
  driverExternalId: string;
  podiumOdd: string;
  poleOdd: string;
  fastestLapOdd: string;
  dnfOdd: string;
};

export type ScoreOutcome =
  | "EXACT_POSITION"
  | "OTHER_PODIUM_POSITION"
  | "WIN"
  | "MISS"
  | "LOSS"
  | "NOT_PREDICTED"
  | "PENDING_RESULT"
  | "MISSING_ODDS";

export type ScoreBreakdownLine = {
  bet: BetKey;
  driverExternalId: string | null;
  /** Original DB string, kept for display and audit. */
  odd: string | null;
  basePoints: number;
  /** Applied percentage (125, 60, 100, 50), null when no points were awarded. */
  percentage: number | null;
  points: number;
  outcome: ScoreOutcome;
  /** V1.5 §1.1 step 3 — true when the DNF shield replaced a 0 on this line. */
  shieldApplied?: boolean;
  /** V1.5 §3.3 — driver replaced by the late swap on this podium slot. */
  swappedFromDriverExternalId?: string | null;
};

/** V1.5 §1.2 — jokers affecting the pure scoring chain. */
export type ScoringJokers = {
  /** Step 5: subtotal × 2. */
  drsDouble?: boolean;
  /** Step 3: DNF/DNS/DSQ podium lines get 50 % of the base instead of 0. */
  dnfShield?: boolean;
};

/** V1.5 §3.3 — late-swap audit carried into `breakdown_json`. */
export type LateSwapApplied = {
  slot: "p1" | "p2" | "p3";
  oldDriverExternalId: string;
};

export type ScoringOptions = {
  v15?: {
    jokers?: ScoringJokers;
    /**
     * Streak count **before** the race. Ignored for non-race sessions.
     * Defaults to 0 (×1,00) when omitted.
     */
    streakBefore?: number;
    lateSwap?: LateSwapApplied;
  };
};

export type BreakdownVersion = 1 | 2;

export type SessionScoreBreakdown = {
  /** 1 = legacy V1 chain, 2 = V1.5 chain (§1.1). */
  version: BreakdownVersion;
  sessionType: SessionType;
  total: number;
  /**
   * False when at least one available bet cannot be scored yet
   * (missing official data or missing odds). The worker must not persist it.
   */
  complete: boolean;
  lines: ScoreBreakdownLine[];
  /** Sum of the rounded lines before DRS/streak multipliers. */
  subtotal: number;
  /** V1.5 only: jokers considered by the chain. */
  jokers?: {
    drsDouble: boolean;
    dnfShield: boolean;
  };
  /** V1.5 only, race only: streak state used for the multiplier. */
  streak?: {
    races: number;
    percentage: number;
  } | null;
  /** V1.5 only: late swap applied to the effective prediction. */
  lateSwap?: LateSwapApplied | null;
};

export type PotentialLine = {
  bet: BetKey;
  driverExternalId: string;
  odd: string | null;
  basePoints: number;
  percentage: number;
  points: number;
};

export type PotentialScore = {
  total: number;
  lines: PotentialLine[];
};

export type ScorePredictionInput = {
  sessionType: SessionType;
  picks: PredictionPicks;
  odds: readonly DriverOdds[];
  result: OfficialSessionResult;
};

/* -------------------------------------------------------------------------- */
/* Integer arithmetic (§4)                                                    */
/* -------------------------------------------------------------------------- */

const ALLOWED_PERCENTAGES = new Set<number>(
  Object.values(SCORING_PERCENTAGES),
);

const ALLOWED_STREAK_PERCENTAGES = new Set<number>(
  Object.values(STREAK_PERCENTAGES),
);

/**
 * `points = round(base × oddCents × pct / 10000)` — integers only.
 * With base ≤ 25, oddCents ≤ 1500 and pct ≤ 125 the product stays far below
 * `Number.MAX_SAFE_INTEGER`.
 */
export function computePoints(
  basePoints: number,
  odd: string,
  percentage: number,
): number {
  if (!Number.isInteger(basePoints) || basePoints < 0) {
    throw new Error(`Invalid base points: ${basePoints}`);
  }
  if (!Number.isInteger(percentage) || !ALLOWED_PERCENTAGES.has(percentage)) {
    throw new Error(`Invalid percentage: ${percentage}`);
  }
  const oddCents = parseOddToCents(odd);
  return Math.round((basePoints * oddCents * percentage) / 10000);
}

const PODIUM_BASE = SCORING_CONSTANTS.BASE_PODIUM_POINTS;
const POLE_BASE = SCORING_CONSTANTS.BASE_POLE_POINTS;
const FASTEST_LAP_BASE = SCORING_CONSTANTS.BASE_FASTEST_LAP_POINTS;
const DNF_BASE = SCORING_CONSTANTS.BASE_DNF_POINTS;

const PODIUM_SLOTS = [
  { bet: "p1", index: 0 },
  { bet: "p2", index: 1 },
  { bet: "p3", index: 2 },
] as const satisfies readonly { bet: BetKey; index: 0 | 1 | 2 }[];

/* -------------------------------------------------------------------------- */
/* Engine                                                                     */
/* -------------------------------------------------------------------------- */

export function scorePrediction(
  input: ScorePredictionInput,
  options: ScoringOptions = {},
): SessionScoreBreakdown {
  const { sessionType, picks, result } = input;
  const v15 = options.v15;
  const jokers = v15?.jokers ?? {};

  if (result.sessionType !== sessionType) {
    throw new Error(
      `Result session type ${result.sessionType} does not match ${sessionType}.`,
    );
  }
  if (jokers.dnfShield && sessionType === "QUALIFYING") {
    throw new Error("The DNF shield is not available for QUALIFYING.");
  }
  if (v15?.lateSwap && sessionType !== "RACE") {
    throw new Error("The late swap is only available for RACE.");
  }

  const oddsByDriver = new Map<string, DriverOdds>();
  for (const odds of input.odds) {
    if (oddsByDriver.has(odds.driverExternalId)) {
      throw new Error(`Duplicate odds for ${odds.driverExternalId}.`);
    }
    oddsByDriver.set(odds.driverExternalId, odds);
  }

  const lines: ScoreBreakdownLine[] = [];
  let complete = true;

  const pushLine = (line: ScoreBreakdownLine) => {
    lines.push(line);
    if (line.outcome === "PENDING_RESULT" || line.outcome === "MISSING_ODDS") {
      complete = false;
    }
  };

  const podiumAvailable =
    result.podium[0] !== null &&
    result.podium[1] !== null &&
    result.podium[2] !== null;

  // --- Podium: exact position (125%) or other podium spot (60%) -----------
  for (const { bet, index } of PODIUM_SLOTS) {
    const driverId = picks[bet];

    if (!driverId) {
      pushLine({
        bet,
        driverExternalId: null,
        odd: null,
        basePoints: PODIUM_BASE,
        percentage: null,
        points: 0,
        outcome: "NOT_PREDICTED",
      });
      continue;
    }

    const odd = oddsByDriver.get(driverId)?.podiumOdd ?? null;
    if (!odd) {
      pushLine({
        bet,
        driverExternalId: driverId,
        odd: null,
        basePoints: PODIUM_BASE,
        percentage: null,
        points: 0,
        outcome: "MISSING_ODDS",
      });
      continue;
    }

    if (!podiumAvailable) {
      pushLine({
        bet,
        driverExternalId: driverId,
        odd,
        basePoints: PODIUM_BASE,
        percentage: null,
        points: 0,
        outcome: "PENDING_RESULT",
      });
      continue;
    }

    if (result.podium[index] === driverId) {
      pushLine({
        bet,
        driverExternalId: driverId,
        odd,
        basePoints: PODIUM_BASE,
        percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
        points: computePoints(
          PODIUM_BASE,
          odd,
          SCORING_PERCENTAGES.PODIUM_EXACT,
        ),
        outcome: "EXACT_POSITION",
      });
    } else if (result.podium.includes(driverId)) {
      pushLine({
        bet,
        driverExternalId: driverId,
        odd,
        basePoints: PODIUM_BASE,
        percentage: SCORING_PERCENTAGES.PODIUM_OTHER_POSITION,
        points: computePoints(
          PODIUM_BASE,
          odd,
          SCORING_PERCENTAGES.PODIUM_OTHER_POSITION,
        ),
        outcome: "OTHER_PODIUM_POSITION",
      });
    } else {
      pushLine({
        bet,
        driverExternalId: driverId,
        odd,
        basePoints: PODIUM_BASE,
        percentage: null,
        points: 0,
        outcome: "MISS",
      });
    }
  }

  // --- Pole (§2.2 reference, not necessarily the race winner) -------------
  if (SESSION_BETS[sessionType].includes("pole")) {
    const driverId = picks.pole;
    if (!driverId) {
      pushLine(emptyLine("pole", POLE_BASE));
    } else {
      const odd = oddsByDriver.get(driverId)?.poleOdd ?? null;
      if (!odd) {
        pushLine(missingOddsLine("pole", driverId, POLE_BASE));
      } else if (!result.poleDriverExternalId) {
        pushLine(pendingLine("pole", driverId, odd, POLE_BASE));
      } else if (result.poleDriverExternalId === driverId) {
        pushLine({
          bet: "pole",
          driverExternalId: driverId,
          odd,
          basePoints: POLE_BASE,
          percentage: SCORING_PERCENTAGES.POLE,
          points: computePoints(POLE_BASE, odd, SCORING_PERCENTAGES.POLE),
          outcome: "WIN",
        });
      } else {
        pushLine(lossLine("pole", driverId, odd, POLE_BASE));
      }
    }
  }

  // --- Fastest lap: rank 1 and finisher (§2.4), race only ------------------
  if (SESSION_BETS[sessionType].includes("fastest_lap")) {
    const driverId = picks.fastest_lap;
    if (!driverId) {
      pushLine(emptyLine("fastest_lap", FASTEST_LAP_BASE));
    } else {
      const odd = oddsByDriver.get(driverId)?.fastestLapOdd ?? null;
      if (!odd) {
        pushLine(missingOddsLine("fastest_lap", driverId, FASTEST_LAP_BASE));
      } else if (!result.fastestLapAvailable) {
        pushLine(pendingLine("fastest_lap", driverId, odd, FASTEST_LAP_BASE));
      } else if (result.fastestLapWinnerDriverId === driverId) {
        pushLine({
          bet: "fastest_lap",
          driverExternalId: driverId,
          odd,
          basePoints: FASTEST_LAP_BASE,
          percentage: SCORING_PERCENTAGES.FASTEST_LAP,
          points: computePoints(
            FASTEST_LAP_BASE,
            odd,
            SCORING_PERCENTAGES.FASTEST_LAP,
          ),
          outcome: "WIN",
        });
      } else {
        pushLine(lossLine("fastest_lap", driverId, odd, FASTEST_LAP_BASE));
      }
    }
  }

  // --- DNF: DNF, DNS or DSQ (§2.4) ----------------------------------------
  if (SESSION_BETS[sessionType].includes("dnf")) {
    const driverId = picks.dnf;
    if (!driverId) {
      pushLine(emptyLine("dnf", DNF_BASE));
    } else {
      const odd = oddsByDriver.get(driverId)?.dnfOdd ?? null;
      if (!odd) {
        pushLine(missingOddsLine("dnf", driverId, DNF_BASE));
      } else if (!result.classificationAvailable) {
        pushLine(pendingLine("dnf", driverId, odd, DNF_BASE));
      } else if (result.nonFinishers.includes(driverId)) {
        pushLine({
          bet: "dnf",
          driverExternalId: driverId,
          odd,
          basePoints: DNF_BASE,
          percentage: SCORING_PERCENTAGES.DNF,
          points: computePoints(DNF_BASE, odd, SCORING_PERCENTAGES.DNF),
          outcome: "WIN",
        });
      } else {
        pushLine(lossLine("dnf", driverId, odd, DNF_BASE));
      }
    }
  }

  // --- V1.5 §1.1 step 3: DNF shield on podium lines ----------------------
  if (jokers.dnfShield) {
    for (const line of lines) {
      if (!isPodiumBet(line.bet)) continue;
      if (line.outcome !== "MISS") continue;
      if (!line.driverExternalId || !line.odd) continue;
      if (!result.nonFinishers.includes(line.driverExternalId)) continue;

      line.points = computePoints(
        PODIUM_BASE,
        line.odd,
        SCORING_PERCENTAGES.DNF_SHIELD,
      );
      line.percentage = SCORING_PERCENTAGES.DNF_SHIELD;
      line.shieldApplied = true;
    }
  }

  // --- V1.5 §3.3: mention the replaced driver on the swapped line ---------
  if (v15?.lateSwap) {
    const line = lines.find((entry) => entry.bet === v15.lateSwap!.slot);
    if (line) {
      line.swappedFromDriverExternalId = v15.lateSwap.oldDriverExternalId;
    }
  }

  // --- V1.5 §1.1 steps 4–7: subtotal, DRS, streak, single rounding --------
  const subtotal = lines.reduce((sum, line) => sum + line.points, 0);
  const streakApplies = v15 !== undefined && sessionType === "RACE";
  const streakPercentage = streakApplies
    ? streakMultiplierPct(v15.streakBefore ?? 0)
    : 100;
  const total = applyScoreMultipliers(subtotal, {
    drsDouble: jokers.drsDouble,
    streakPercentage,
  });

  if (!v15) {
    return {
      version: 1,
      sessionType,
      total,
      complete,
      lines,
      subtotal,
    };
  }

  return {
    version: 2,
    sessionType,
    total,
    complete,
    lines,
    subtotal,
    jokers: {
      drsDouble: jokers.drsDouble === true,
      dnfShield: jokers.dnfShield === true,
    },
    streak: streakApplies
      ? { races: v15.streakBefore ?? 0, percentage: streakPercentage }
      : null,
    lateSwap: v15.lateSwap ?? null,
  };
}

/* -------------------------------------------------------------------------- */
/* V1.5 multipliers (§1.1 steps 5–7)                                          */
/* -------------------------------------------------------------------------- */

/**
 * Applies the DRS and streak multipliers to the subtotal with **one single
 * rounding**. `100` means no streak bonus; only the race can pass `110/120/130`.
 */
export function applyScoreMultipliers(
  subtotal: number,
  options: { drsDouble?: boolean; streakPercentage?: number } = {},
): number {
  if (!Number.isInteger(subtotal) || subtotal < 0) {
    throw new Error(`Invalid subtotal: ${subtotal}`);
  }
  const streakPercentage = options.streakPercentage ?? 100;
  if (
    !Number.isInteger(streakPercentage) ||
    !ALLOWED_STREAK_PERCENTAGES.has(streakPercentage)
  ) {
    throw new Error(`Invalid streak percentage: ${streakPercentage}`);
  }
  const drsFactor = options.drsDouble ? 2 : 1;
  return Math.round((subtotal * drsFactor * streakPercentage) / 100);
}

function isPodiumBet(bet: BetKey): bet is "p1" | "p2" | "p3" {
  return bet === "p1" || bet === "p2" || bet === "p3";
}

/* -------------------------------------------------------------------------- */
/* Live maximum potential (UI)                                                */
/* -------------------------------------------------------------------------- */

const POTENTIAL_BETS: readonly {
  bet: BetKey;
  basePoints: number;
  percentage: number;
  oddField: keyof Pick<
    DriverOdds,
    "podiumOdd" | "poleOdd" | "fastestLapOdd" | "dnfOdd"
  >;
}[] = [
  {
    bet: "p1",
    basePoints: PODIUM_BASE,
    percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
    oddField: "podiumOdd",
  },
  {
    bet: "p2",
    basePoints: PODIUM_BASE,
    percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
    oddField: "podiumOdd",
  },
  {
    bet: "p3",
    basePoints: PODIUM_BASE,
    percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
    oddField: "podiumOdd",
  },
  {
    bet: "pole",
    basePoints: POLE_BASE,
    percentage: SCORING_PERCENTAGES.POLE,
    oddField: "poleOdd",
  },
  {
    bet: "fastest_lap",
    basePoints: FASTEST_LAP_BASE,
    percentage: SCORING_PERCENTAGES.FASTEST_LAP,
    oddField: "fastestLapOdd",
  },
  {
    bet: "dnf",
    basePoints: DNF_BASE,
    percentage: SCORING_PERCENTAGES.DNF,
    oddField: "dnfOdd",
  },
];

/**
 * "Max +N pts": each podium pick is assumed at its exact position (125 %),
 * other bets at 100 %. Only available bets with a pick produce a line.
 */
export function computePotentialScore(input: {
  sessionType: SessionType;
  picks: PredictionPicks;
  odds: readonly DriverOdds[];
}): PotentialScore {
  const oddsByDriver = new Map<string, DriverOdds>();
  for (const entry of input.odds) {
    if (oddsByDriver.has(entry.driverExternalId)) {
      throw new Error(`Duplicate odds for ${entry.driverExternalId}.`);
    }
    oddsByDriver.set(entry.driverExternalId, entry);
  }

  const lines: PotentialLine[] = [];

  for (const config of POTENTIAL_BETS) {
    if (!SESSION_BETS[input.sessionType].includes(config.bet)) continue;

    const driverId = input.picks[config.bet];
    if (!driverId) continue;

    const odd = oddsByDriver.get(driverId)?.[config.oddField] ?? null;
    lines.push({
      bet: config.bet,
      driverExternalId: driverId,
      odd,
      basePoints: config.basePoints,
      percentage: config.percentage,
      points: odd
        ? computePoints(config.basePoints, odd, config.percentage)
        : 0,
    });
  }

  return {
    total: lines.reduce((sum, line) => sum + line.points, 0),
    lines,
  };
}

/* -------------------------------------------------------------------------- */
/* Line helpers                                                               */
/* -------------------------------------------------------------------------- */

function emptyLine(bet: BetKey, basePoints: number): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId: null,
    odd: null,
    basePoints,
    percentage: null,
    points: 0,
    outcome: "NOT_PREDICTED",
  };
}

function missingOddsLine(
  bet: BetKey,
  driverExternalId: string,
  basePoints: number,
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId,
    odd: null,
    basePoints,
    percentage: null,
    points: 0,
    outcome: "MISSING_ODDS",
  };
}

function pendingLine(
  bet: BetKey,
  driverExternalId: string,
  odd: string,
  basePoints: number,
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId,
    odd,
    basePoints,
    percentage: null,
    points: 0,
    outcome: "PENDING_RESULT",
  };
}

function lossLine(
  bet: BetKey,
  driverExternalId: string,
  odd: string,
  basePoints: number,
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId,
    odd,
    basePoints,
    percentage: null,
    points: 0,
    outcome: "LOSS",
  };
}
