import type { OfficialSessionResult } from "./classification";
import {
  SESSION_BETS,
  SCORING_CONSTANTS,
  SCORING_PERCENTAGES,
  type BetKey,
  type SessionType,
} from "./domain";
import { parseOddToCents } from "./odds";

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
  /** Applied percentage (125, 60, 100), null when no points were awarded. */
  percentage: number | null;
  points: number;
  outcome: ScoreOutcome;
};

export type SessionScoreBreakdown = {
  sessionType: SessionType;
  total: number;
  /**
   * False when at least one available bet cannot be scored yet
   * (missing official data or missing odds). The worker must not persist it.
   */
  complete: boolean;
  lines: ScoreBreakdownLine[];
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
): SessionScoreBreakdown {
  const { sessionType, picks, result } = input;

  if (result.sessionType !== sessionType) {
    throw new Error(
      `Result session type ${result.sessionType} does not match ${sessionType}.`,
    );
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

  const total = lines.reduce((sum, line) => sum + line.points, 0);

  return { sessionType, total, complete, lines };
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
