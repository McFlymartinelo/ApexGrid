import type { OfficialSessionResult } from "./classification";
import {
  PADDOCK_CONSTANTS,
  SESSION_BETS,
  SCORING_CONSTANTS,
  SCORING_PERCENTAGES,
  STREAK_PERCENTAGES,
  isQualifyingSession,
  type BetKey,
  type PaddockBetKey,
  type PaddockDnfBucket,
  type SessionType,
} from "./domain";
import { parseOddToCents } from "./odds";
import {
  paddockRarityBonus,
  type PaddockDnfBucketResolution,
  type PaddockDuelResolution,
  type PaddockSafetyCarResolution,
} from "./paddock";
import { streakMultiplierPct } from "./streak";

/* -------------------------------------------------------------------------- */
/* Public types                                                               */
/* -------------------------------------------------------------------------- */

export type PredictionPicks = {
  p1: string | null;
  p2: string | null;
  p3: string | null;
  /** Top 10 extension; optional for backward compatibility (V1 rows). */
  p4?: string | null;
  p5?: string | null;
  p6?: string | null;
  p7?: string | null;
  p8?: string | null;
  p9?: string | null;
  p10?: string | null;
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
  | "TOP10_CONSOLATION"
  | "OTHER_TOP10_POSITION"
  | "WIN"
  | "MISS"
  | "LOSS"
  | "VOID"
  | "NOT_PREDICTED"
  | "PENDING_RESULT"
  | "MISSING_ODDS";

export type ScoreBreakdownLine = {
  bet: BetKey | PaddockBetKey;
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
  /** V2 Lot A §2.3 — integer share (%) of the same answer among all players. */
  sharePct?: number;
  /** V2 Lot A §2.3 — rarity bonus applied to the Paddock base (0–10). */
  rarityBonus?: number;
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

/** V2 Lot A — answers stored in `paddock_picks` (all optional). */
export type PaddockScoringPicks = {
  duelDriverExternalId: string | null;
  safetyCarDeployed: boolean | null;
  dnfBucket: PaddockDnfBucket | null;
};

/** V2 Lot A §2.3 — Paddock lines appended to the regular scoring chain. */
export type PaddockScoringInput = {
  picks: PaddockScoringPicks;
  duel: PaddockDuelResolution;
  safetyCar: PaddockSafetyCarResolution;
  dnfBucket: PaddockDnfBucketResolution;
  /**
   * Global share (integer 0–100) of the answer given by this player, per
   * question. Required only for questions the player answered.
   */
  sharesPct: {
    duel: number | null;
    safetyCar: number | null;
    dnfBucket: number | null;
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
  /** V2 Lot A — optional so V1/V1.5 callers stay unchanged. */
  paddock?: PaddockScoringInput;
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
const TOP10_BASE = SCORING_CONSTANTS.BASE_TOP10_POINTS;
const POLE_BASE = SCORING_CONSTANTS.BASE_POLE_POINTS;
const FASTEST_LAP_BASE = SCORING_CONSTANTS.BASE_FASTEST_LAP_POINTS;
const DNF_BASE = SCORING_CONSTANTS.BASE_DNF_POINTS;

const POSITION_SLOTS = [
  { bet: "p1", position: 1, basePoints: PODIUM_BASE },
  { bet: "p2", position: 2, basePoints: PODIUM_BASE },
  { bet: "p3", position: 3, basePoints: PODIUM_BASE },
  { bet: "p4", position: 4, basePoints: TOP10_BASE },
  { bet: "p5", position: 5, basePoints: TOP10_BASE },
  { bet: "p6", position: 6, basePoints: TOP10_BASE },
  { bet: "p7", position: 7, basePoints: TOP10_BASE },
  { bet: "p8", position: 8, basePoints: TOP10_BASE },
  { bet: "p9", position: 9, basePoints: TOP10_BASE },
  { bet: "p10", position: 10, basePoints: TOP10_BASE },
] as const satisfies readonly {
  bet: BetKey;
  position: number;
  basePoints: number;
}[];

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

  if (input.paddock && sessionType !== "RACE") {
    throw new Error("Paddock scoring is only available for RACE.");
  }

  if (result.sessionType !== sessionType) {
    throw new Error(
      `Result session type ${result.sessionType} does not match ${sessionType}.`,
    );
  }
  if (jokers.dnfShield && isQualifyingSession(sessionType)) {
    throw new Error(`The DNF shield is not available for ${sessionType}.`);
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

  // --- P1–P10: podium (base 25) and points zone (base 15) -----------------
  for (const { bet, position, basePoints } of POSITION_SLOTS) {
    if (!SESSION_BETS[sessionType].includes(bet)) continue;

    const driverId = picks[bet] ?? null;

    if (!driverId) {
      pushLine(emptyLine(bet, basePoints));
      continue;
    }

    const odd = oddsByDriver.get(driverId)?.podiumOdd ?? null;
    if (!odd) {
      pushLine(missingOddsLine(bet, driverId, basePoints));
      continue;
    }

    const actualPosition = result.positionsByDriver[driverId] ?? null;

    if (position <= 3) {
      if (!podiumAvailable) {
        pushLine(pendingLine(bet, driverId, odd, basePoints));
        continue;
      }

      if (actualPosition === position) {
        pushLine({
          bet,
          driverExternalId: driverId,
          odd,
          basePoints,
          percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
          points: computePoints(
            basePoints,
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
          basePoints,
          percentage: SCORING_PERCENTAGES.PODIUM_OTHER_POSITION,
          points: computePoints(
            basePoints,
            odd,
            SCORING_PERCENTAGES.PODIUM_OTHER_POSITION,
          ),
          outcome: "OTHER_PODIUM_POSITION",
        });
      } else if (
        actualPosition !== null &&
        actualPosition >= 4 &&
        actualPosition <= 10
      ) {
        // Podium pick that finishes in the points: small consolation.
        pushLine({
          bet,
          driverExternalId: driverId,
          odd,
          basePoints,
          percentage: SCORING_PERCENTAGES.PODIUM_TOP10_CONSOLATION,
          points: computePoints(
            basePoints,
            odd,
            SCORING_PERCENTAGES.PODIUM_TOP10_CONSOLATION,
          ),
          outcome: "TOP10_CONSOLATION",
        });
      } else {
        pushLine(missLine(bet, driverId, odd, basePoints));
      }
      continue;
    }

    // P4–P10: exact position, or another top-10 spot within ±6 ranks.
    if (!result.classificationAvailable) {
      pushLine(pendingLine(bet, driverId, odd, basePoints));
      continue;
    }

    if (actualPosition === position) {
      pushLine({
        bet,
        driverExternalId: driverId,
        odd,
        basePoints,
        percentage: SCORING_PERCENTAGES.TOP10_EXACT,
        points: computePoints(
          basePoints,
          odd,
          SCORING_PERCENTAGES.TOP10_EXACT,
        ),
        outcome: "EXACT_POSITION",
      });
    } else if (
      actualPosition !== null &&
      actualPosition >= 1 &&
      actualPosition <= 10 &&
      Math.abs(actualPosition - position) <= 6
    ) {
      pushLine({
        bet,
        driverExternalId: driverId,
        odd,
        basePoints,
        percentage: SCORING_PERCENTAGES.TOP10_OTHER_POSITION,
        points: computePoints(
          basePoints,
          odd,
          SCORING_PERCENTAGES.TOP10_OTHER_POSITION,
        ),
        outcome: "OTHER_TOP10_POSITION",
      });
    } else {
      pushLine(missLine(bet, driverId, odd, basePoints));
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

  // --- V2 Lot A §2.3: Paddock lines (subtotal, then DRS / streak) ---------
  if (input.paddock) {
    for (const line of buildPaddockLines(input.paddock)) {
      pushLine(line);
    }
  }

  // --- V1.5 §1.1 step 3: DNF shield on podium lines ----------------------
  if (jokers.dnfShield) {
    for (const line of lines) {
      if (!isPodiumBet(line.bet)) continue;
      // The shield replaces a miss, including the small 25 % top-10
      // consolation, with 50 % of the podium base.
      if (
        line.outcome !== "MISS" &&
        line.outcome !== "TOP10_CONSOLATION"
      ) {
        continue;
      }
      if (!line.driverExternalId || !line.odd) continue;
      if (!result.nonFinishers.includes(line.driverExternalId)) continue;

      line.points = computePoints(
        PODIUM_BASE,
        line.odd,
        SCORING_PERCENTAGES.DNF_SHIELD,
      );
      line.percentage = SCORING_PERCENTAGES.DNF_SHIELD;
      line.outcome = "MISS";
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

function isPodiumBet(bet: BetKey | PaddockBetKey): bet is "p1" | "p2" | "p3" {
  return bet === "p1" || bet === "p2" || bet === "p3";
}

/* -------------------------------------------------------------------------- */
/* V2 Lot A — Paddock lines (§2.3)                                            */
/* -------------------------------------------------------------------------- */

/** Adds the three Paddock lines; they join the subtotal like any other bet. */
function buildPaddockLines(input: PaddockScoringInput): ScoreBreakdownLine[] {
  const lines: ScoreBreakdownLine[] = [];
  const { picks, sharesPct } = input;

  // --- Teammate duel -----------------------------------------------------
  if (picks.duelDriverExternalId === null) {
    lines.push(emptyLine("PADDOCK_DUEL", PADDOCK_CONSTANTS.BASE_POINTS));
  } else if (input.duel.status === "PENDING") {
    lines.push(
      paddockPendingLine("PADDOCK_DUEL", picks.duelDriverExternalId),
    );
  } else if (input.duel.status === "VOID") {
    lines.push(
      paddockVoidLine(
        "PADDOCK_DUEL",
        picks.duelDriverExternalId,
        sharesPct.duel,
      ),
    );
  } else {
    lines.push(
      paddockResolvedLine(
        "PADDOCK_DUEL",
        picks.duelDriverExternalId,
        input.duel.winnerDriverExternalId === picks.duelDriverExternalId,
        requirePaddockShare(sharesPct.duel, "PADDOCK_DUEL"),
      ),
    );
  }

  // --- Safety Car --------------------------------------------------------
  if (picks.safetyCarDeployed === null) {
    lines.push(emptyLine("PADDOCK_SAFETY_CAR", PADDOCK_CONSTANTS.BASE_POINTS));
  } else if (input.safetyCar.status === "PENDING") {
    lines.push(paddockPendingLine("PADDOCK_SAFETY_CAR", null));
  } else {
    lines.push(
      paddockResolvedLine(
        "PADDOCK_SAFETY_CAR",
        null,
        picks.safetyCarDeployed === input.safetyCar.deployed,
        requirePaddockShare(sharesPct.safetyCar, "PADDOCK_SAFETY_CAR"),
      ),
    );
  }

  // --- DNF bucket --------------------------------------------------------
  if (picks.dnfBucket === null) {
    lines.push(emptyLine("PADDOCK_DNF_BUCKET", PADDOCK_CONSTANTS.BASE_POINTS));
  } else if (input.dnfBucket.status === "PENDING") {
    lines.push(paddockPendingLine("PADDOCK_DNF_BUCKET", null));
  } else {
    lines.push(
      paddockResolvedLine(
        "PADDOCK_DNF_BUCKET",
        null,
        picks.dnfBucket === input.dnfBucket.bucket,
        requirePaddockShare(sharesPct.dnfBucket, "PADDOCK_DNF_BUCKET"),
      ),
    );
  }

  return lines;
}

function requirePaddockShare(
  sharePct: number | null,
  bet: PaddockBetKey,
): number {
  if (sharePct === null) {
    throw new Error(`Missing rarity share for ${bet}.`);
  }
  return sharePct;
}

function paddockResolvedLine(
  bet: PaddockBetKey,
  driverExternalId: string | null,
  won: boolean,
  sharePct: number,
): ScoreBreakdownLine {
  const rarityBonus = paddockRarityBonus(sharePct);

  return {
    bet,
    driverExternalId,
    odd: null,
    basePoints: PADDOCK_CONSTANTS.BASE_POINTS,
    percentage: null,
    points: won ? PADDOCK_CONSTANTS.BASE_POINTS + rarityBonus : 0,
    outcome: won ? "WIN" : "LOSS",
    sharePct,
    rarityBonus,
  };
}

function paddockPendingLine(
  bet: PaddockBetKey,
  driverExternalId: string | null,
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId,
    odd: null,
    basePoints: PADDOCK_CONSTANTS.BASE_POINTS,
    percentage: null,
    points: 0,
    outcome: "PENDING_RESULT",
  };
}

function paddockVoidLine(
  bet: PaddockBetKey,
  driverExternalId: string | null,
  sharePct: number | null,
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId,
    odd: null,
    basePoints: PADDOCK_CONSTANTS.BASE_POINTS,
    percentage: null,
    points: 0,
    outcome: "VOID",
    ...(sharePct !== null ? { sharePct } : {}),
  };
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
  ...POSITION_SLOTS.map((slot) => ({
    bet: slot.bet,
    basePoints: slot.basePoints,
    percentage:
      slot.position <= 3
        ? SCORING_PERCENTAGES.PODIUM_EXACT
        : SCORING_PERCENTAGES.TOP10_EXACT,
    oddField: "podiumOdd" as const,
  })),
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

function emptyLine(
  bet: BetKey | PaddockBetKey,
  basePoints: number,
): ScoreBreakdownLine {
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

function missLine(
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
    outcome: "MISS",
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
