import {
  POSITION_BETS,
  requiredPositionBets,
  type BetKey,
  type PositionBet,
  type SessionType,
} from "./domain";

/** Draft grid used by the picker and the editor (Top 10 + fact bets). */
export type DraftPicks = {
  p1: string | null;
  p2: string | null;
  p3: string | null;
  p4: string | null;
  p5: string | null;
  p6: string | null;
  p7: string | null;
  p8: string | null;
  p9: string | null;
  p10: string | null;
  pole: string | null;
  fastest_lap: string | null;
  dnf: string | null;
};

export const EMPTY_PICKS: DraftPicks = {
  p1: null,
  p2: null,
  p3: null,
  p4: null,
  p5: null,
  p6: null,
  p7: null,
  p8: null,
  p9: null,
  p10: null,
  pole: null,
  fastest_lap: null,
  dnf: null,
};

export const POSITION_SLOTS = POSITION_BETS;
export type PositionSlot = PositionBet;

export const PODIUM_SLOTS = ["p1", "p2", "p3"] as const;
export type PodiumSlot = (typeof PODIUM_SLOTS)[number];

/** P4–P10: the F1 points zone. */
export const POINTS_SLOTS = [
  "p4",
  "p5",
  "p6",
  "p7",
  "p8",
  "p9",
  "p10",
] as const;
export type PointsSlot = (typeof POINTS_SLOTS)[number];

export function isPodiumSlot(bet: BetKey): bet is PodiumSlot {
  return bet === "p1" || bet === "p2" || bet === "p3";
}

export function isPositionSlot(bet: BetKey): bet is PositionSlot {
  return (POSITION_SLOTS as readonly string[]).includes(bet);
}

export function findPositionSlot(
  picks: DraftPicks,
  driverId: string,
): PositionSlot | null {
  return POSITION_SLOTS.find((slot) => picks[slot] === driverId) ?? null;
}

export function findPodiumSlot(
  picks: DraftPicks,
  driverId: string,
): PodiumSlot | null {
  const slot = findPositionSlot(picks, driverId);
  return slot !== null && isPodiumSlot(slot) ? slot : null;
}

/**
 * Selecting a driver already placed elsewhere swaps the two slots. If the
 * original slot was empty, it stays empty: never copy a driver, never leave a
 * duplicate — across the whole Top 10.
 */
export function selectPositionDriver(
  picks: DraftPicks,
  slot: PositionSlot,
  driverId: string,
): DraftPicks {
  const next: DraftPicks = { ...picks };
  if (next[slot] === driverId) return next;

  const previousSlot = POSITION_SLOTS.find(
    (candidate) => candidate !== slot && next[candidate] === driverId,
  );

  if (previousSlot) {
    next[previousSlot] = next[slot];
  }
  next[slot] = driverId;
  return next;
}

export function selectPodiumDriver(
  picks: DraftPicks,
  slot: PodiumSlot,
  driverId: string,
): DraftPicks {
  return selectPositionDriver(picks, slot, driverId);
}

/** First place left to fill, null when the grid is complete. */
export function nextEmptySlot(
  picks: DraftPicks,
  slots: readonly PositionSlot[],
): PositionSlot | null {
  return slots.find((slot) => picks[slot] === null) ?? null;
}

/**
 * Fills only the empty places, best-ranked free driver first. Drivers already
 * placed by the player never move.
 */
export function fillEmptySlots(
  picks: DraftPicks,
  slots: readonly PositionSlot[],
  rankedDriverIds: readonly string[],
): DraftPicks {
  const next: DraftPicks = { ...picks };
  const free = rankedDriverIds.filter(
    (driverId) => findPositionSlot(picks, driverId) === null,
  );
  for (const slot of slots) {
    if (next[slot] === null) next[slot] = free.shift() ?? null;
  }
  return next;
}

/** Direct assignment for pole / fastest lap / DNF. */
export function selectDriverForBet(
  picks: DraftPicks,
  bet: BetKey,
  driverId: string,
): DraftPicks {
  if (isPositionSlot(bet)) {
    return selectPositionDriver(picks, bet, driverId);
  }
  const next: DraftPicks = { ...picks };
  next[bet] = driverId;
  return next;
}

export function hasCompletePodium(picks: DraftPicks): boolean {
  return (
    picks.p1 !== null &&
    picks.p2 !== null &&
    picks.p3 !== null &&
    new Set([picks.p1, picks.p2, picks.p3]).size === 3
  );
}

/** The Top 10 is complete when every required position is filled and unique. */
export function hasCompleteGrid(
  sessionType: SessionType,
  picks: DraftPicks,
): boolean {
  const required = requiredPositionBets(sessionType) as readonly PositionSlot[];
  const values = required.map((slot) => picks[slot]);
  return (
    values.every((value) => value !== null) &&
    new Set(values).size === values.length
  );
}

export function countPickedBets(
  picks: DraftPicks,
  bets: readonly BetKey[],
): number {
  return bets.filter((bet) => picks[bet] !== null).length;
}
