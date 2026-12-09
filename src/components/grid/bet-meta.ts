import {
  SESSION_RULES,
  SCORING_CONSTANTS,
  SCORING_PERCENTAGES,
  type BetKey,
  type SessionType,
} from "@/lib/domain";
import type { WeekendOdds } from "@/lib/weekend-types";

export type BetMeta = {
  short: string;
  label: string;
  subtitle: string;
  basePoints: number;
  percentage: number;
};

const BASE_META: Record<BetKey, BetMeta> = {
  p1: {
    short: "P1",
    label: "Position P1",
    subtitle: "Base 25 × 125 %",
    basePoints: SCORING_CONSTANTS.BASE_PODIUM_POINTS,
    percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
  },
  p2: {
    short: "P2",
    label: "Position P2",
    subtitle: "Base 25 × 125 %",
    basePoints: SCORING_CONSTANTS.BASE_PODIUM_POINTS,
    percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
  },
  p3: {
    short: "P3",
    label: "Position P3",
    subtitle: "Base 25 × 125 %",
    basePoints: SCORING_CONSTANTS.BASE_PODIUM_POINTS,
    percentage: SCORING_PERCENTAGES.PODIUM_EXACT,
  },
  pole: {
    short: "POLE",
    label: "Pole",
    subtitle: "Base 15 × 100 %",
    basePoints: SCORING_CONSTANTS.BASE_POLE_POINTS,
    percentage: SCORING_PERCENTAGES.POLE,
  },
  fastest_lap: {
    short: "MT",
    label: "Meilleur tour",
    subtitle: "Base 15 × 100 % • finisher requis",
    basePoints: SCORING_CONSTANTS.BASE_FASTEST_LAP_POINTS,
    percentage: SCORING_PERCENTAGES.FASTEST_LAP,
  },
  dnf: {
    short: "DNF",
    label: "Abandon",
    subtitle: "Base 20 × 100 % • DNF / DNS / DSQ",
    basePoints: SCORING_CONSTANTS.BASE_DNF_POINTS,
    percentage: SCORING_PERCENTAGES.DNF,
  },
};

export function betMetaFor(bet: BetKey, sessionType: SessionType): BetMeta {
  if (bet !== "pole") return BASE_META[bet];
  return {
    ...BASE_META.pole,
    label: `Pole (${SESSION_RULES[sessionType].poleReference})`,
  };
}

export type WeekendOddField =
  | "podiumOdd"
  | "poleOdd"
  | "fastestLapOdd"
  | "dnfOdd";

export function oddFieldForBet(bet: BetKey): WeekendOddField {
  switch (bet) {
    case "p1":
    case "p2":
    case "p3":
      return "podiumOdd";
    case "pole":
      return "poleOdd";
    case "fastest_lap":
      return "fastestLapOdd";
    case "dnf":
      return "dnfOdd";
  }
}

export function oddForBet(
  odds: WeekendOdds | undefined,
  bet: BetKey,
): string | null {
  if (!odds) return null;
  return odds[oddFieldForBet(bet)] ?? null;
}
