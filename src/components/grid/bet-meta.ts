import {
  PADDOCK_CONSTANTS,
  SESSION_RULES,
  SCORING_CONSTANTS,
  SCORING_PERCENTAGES,
  type BetKey,
  type PaddockBetKey,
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
  p4: {
    short: "P4",
    label: "Position P4",
    subtitle: "Base 15 × 125 % • Top 10 ±6 = 50 %",
    basePoints: SCORING_CONSTANTS.BASE_TOP10_POINTS,
    percentage: SCORING_PERCENTAGES.TOP10_EXACT,
  },
  p5: {
    short: "P5",
    label: "Position P5",
    subtitle: "Base 15 × 125 % • Top 10 ±6 = 50 %",
    basePoints: SCORING_CONSTANTS.BASE_TOP10_POINTS,
    percentage: SCORING_PERCENTAGES.TOP10_EXACT,
  },
  p6: {
    short: "P6",
    label: "Position P6",
    subtitle: "Base 15 × 125 % • Top 10 ±6 = 50 %",
    basePoints: SCORING_CONSTANTS.BASE_TOP10_POINTS,
    percentage: SCORING_PERCENTAGES.TOP10_EXACT,
  },
  p7: {
    short: "P7",
    label: "Position P7",
    subtitle: "Base 15 × 125 % • Top 10 ±6 = 50 %",
    basePoints: SCORING_CONSTANTS.BASE_TOP10_POINTS,
    percentage: SCORING_PERCENTAGES.TOP10_EXACT,
  },
  p8: {
    short: "P8",
    label: "Position P8",
    subtitle: "Base 15 × 125 % • Top 10 ±6 = 50 %",
    basePoints: SCORING_CONSTANTS.BASE_TOP10_POINTS,
    percentage: SCORING_PERCENTAGES.TOP10_EXACT,
  },
  p9: {
    short: "P9",
    label: "Position P9",
    subtitle: "Base 15 × 125 % • Top 10 ±6 = 50 %",
    basePoints: SCORING_CONSTANTS.BASE_TOP10_POINTS,
    percentage: SCORING_PERCENTAGES.TOP10_EXACT,
  },
  p10: {
    short: "P10",
    label: "Position P10",
    subtitle: "Base 15 × 125 % • Top 10 ±6 = 50 %",
    basePoints: SCORING_CONSTANTS.BASE_TOP10_POINTS,
    percentage: SCORING_PERCENTAGES.TOP10_EXACT,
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

/**
 * V2 Lot A — display metadata for Paddock lines. They use a flat base and the
 * rarity bonus instead of an odd, so the percentages stay at 0.
 */
const PADDOCK_META: Record<PaddockBetKey, BetMeta> = {
  PADDOCK_DUEL: {
    short: "DUEL",
    label: "Duel coéquipiers",
    subtitle: "Base 10 + bonus de rareté",
    basePoints: PADDOCK_CONSTANTS.BASE_POINTS,
    percentage: 0,
  },
  PADDOCK_SAFETY_CAR: {
    short: "SC",
    label: "Safety Car",
    subtitle: "Base 10 + bonus de rareté",
    basePoints: PADDOCK_CONSTANTS.BASE_POINTS,
    percentage: 0,
  },
  PADDOCK_DNF_BUCKET: {
    short: "DNF",
    label: "Abandons (seau)",
    subtitle: "Base 10 + bonus de rareté",
    basePoints: PADDOCK_CONSTANTS.BASE_POINTS,
    percentage: 0,
  },
};

export function paddockBetMetaFor(bet: PaddockBetKey): BetMeta {
  return PADDOCK_META[bet];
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
    case "p4":
    case "p5":
    case "p6":
    case "p7":
    case "p8":
    case "p9":
    case "p10":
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
