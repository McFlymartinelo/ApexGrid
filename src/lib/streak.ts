import {
  STREAK_PERCENTAGES,
  type StreakPercentage,
} from "./domain";
import type { SessionScoreBreakdown } from "./scoring";

/**
 * V1.5 §1.4 — race streak.
 *
 * A Grand Prix counts when its **RACE** session awarded at least one exact
 * podium position (P1, P2 or P3). The multiplier of a race depends on the
 * streak **before** that race, and applies to the RACE only:
 *
 *   0–2 → ×1,00 · 3 → ×1,10 · 4 → ×1,20 · 5+ → ×1,30 (cap)
 *
 * A cancelled GP is ignored (it neither increments nor resets the streak).
 * No grid, or zero exact position, resets it to 0.
 */

/** What happened for one race, as far as the streak is concerned. */
export type RaceStreakSignal =
  | { kind: "CANCELLED" }
  | { kind: "NO_GRID" }
  | { kind: "SCORED"; exactPodiumPositions: number };

export type RaceStreakState = {
  /** Streak before the race, used to pick the multiplier. */
  before: number;
  /** Multiplier applied to this race (100 when the GP is cancelled). */
  percentage: StreakPercentage;
  /** Streak after the race. */
  after: number;
  /** True when this GP does not modify the streak (cancelled or no grid). */
  skipped: boolean;
};

/** Streak multiplier for a race, based on the streak before it. */
export function streakMultiplierPct(streakBefore: number): StreakPercentage {
  if (!Number.isInteger(streakBefore) || streakBefore < 0) {
    throw new Error(`Invalid streak: ${streakBefore}`);
  }
  if (streakBefore >= 5) return STREAK_PERCENTAGES.TIER_5;
  if (streakBefore === 4) return STREAK_PERCENTAGES.TIER_4;
  if (streakBefore === 3) return STREAK_PERCENTAGES.TIER_3;
  return STREAK_PERCENTAGES.BASE;
}

/**
 * Applies one race to the streak. A cancelled GP keeps the streak untouched;
 * no grid or zero exact position resets it; one exact position increments it.
 */
export function applyRaceToStreak(
  streakBefore: number,
  signal: RaceStreakSignal,
): number {
  if (!Number.isInteger(streakBefore) || streakBefore < 0) {
    throw new Error(`Invalid streak: ${streakBefore}`);
  }

  if (signal.kind === "CANCELLED") return streakBefore;

  if (signal.kind === "SCORED") {
    if (
      !Number.isInteger(signal.exactPodiumPositions) ||
      signal.exactPodiumPositions < 0
    ) {
      throw new Error(
        `Invalid exact podium positions: ${signal.exactPodiumPositions}`,
      );
    }
    return signal.exactPodiumPositions > 0 ? streakBefore + 1 : 0;
  }

  return 0;
}

/** Computes the state of one race from the streak before it. */
export function computeRaceStreak(
  streakBefore: number,
  signal: RaceStreakSignal,
): RaceStreakState {
  const after = applyRaceToStreak(streakBefore, signal);
  return {
    before: streakBefore,
    percentage:
      signal.kind === "CANCELLED"
        ? STREAK_PERCENTAGES.BASE
        : streakMultiplierPct(streakBefore),
    after,
    skipped: signal.kind === "CANCELLED" || signal.kind === "NO_GRID",
  };
}

/**
 * Recomputes a whole run, in round order. Changing an earlier signal naturally
 * cascades into every later multiplier — the worker persists the result inside
 * the same transaction (Phase 3).
 */
export function computeRaceStreakRun(
  signals: readonly RaceStreakSignal[],
): RaceStreakState[] {
  const states: RaceStreakState[] = [];
  let streak = 0;

  for (const signal of signals) {
    const state = computeRaceStreak(streak, signal);
    states.push(state);
    streak = state.after;
  }

  return states;
}

/** Number of exact podium positions (P1, P2, P3) in a race breakdown. */
export function countExactPodiumPositions(
  score: Pick<SessionScoreBreakdown, "lines"> | null | undefined,
): number {
  if (!score) return 0;
  return score.lines.filter(
    (line) =>
      isPodiumBet(line.bet) && line.outcome === "EXACT_POSITION",
  ).length;
}

/** Converts a stored race score into the signal expected by the run. */
export function raceSignalFromScore(
  score: Pick<SessionScoreBreakdown, "lines"> | null | undefined,
  options: { cancelled?: boolean } = {},
): RaceStreakSignal {
  if (options.cancelled) return { kind: "CANCELLED" };
  if (!score) return { kind: "NO_GRID" };
  return {
    kind: "SCORED",
    exactPodiumPositions: countExactPodiumPositions(score),
  };
}

function isPodiumBet(bet: string): boolean {
  return bet === "p1" || bet === "p2" || bet === "p3";
}
