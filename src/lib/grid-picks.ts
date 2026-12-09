import type { BetKey } from "./domain";

/** Draft grid used by the picker and the editor. */
export type DraftPicks = {
  p1: string | null;
  p2: string | null;
  p3: string | null;
  pole: string | null;
  fastest_lap: string | null;
  dnf: string | null;
};

export const EMPTY_PICKS: DraftPicks = {
  p1: null,
  p2: null,
  p3: null,
  pole: null,
  fastest_lap: null,
  dnf: null,
};

export const PODIUM_SLOTS = ["p1", "p2", "p3"] as const;
export type PodiumSlot = (typeof PODIUM_SLOTS)[number];

export function isPodiumSlot(bet: BetKey): bet is PodiumSlot {
  return bet === "p1" || bet === "p2" || bet === "p3";
}

export function findPodiumSlot(
  picks: DraftPicks,
  driverId: string,
): PodiumSlot | null {
  return PODIUM_SLOTS.find((slot) => picks[slot] === driverId) ?? null;
}

/**
 * §9 — Selecting a driver already placed on the podium swaps the two slots.
 * If the original slot was empty, it stays empty: never copy a driver, never
 * leave a duplicate.
 */
export function selectPodiumDriver(
  picks: DraftPicks,
  slot: PodiumSlot,
  driverId: string,
): DraftPicks {
  const next: DraftPicks = { ...picks };
  if (next[slot] === driverId) return next;

  const previousSlot = PODIUM_SLOTS.find(
    (candidate) => candidate !== slot && next[candidate] === driverId,
  );

  if (previousSlot) {
    next[previousSlot] = next[slot];
  }
  next[slot] = driverId;
  return next;
}

/** Direct assignment for pole / fastest lap / DNF. */
export function selectDriverForBet(
  picks: DraftPicks,
  bet: BetKey,
  driverId: string,
): DraftPicks {
  if (isPodiumSlot(bet)) {
    return selectPodiumDriver(picks, bet, driverId);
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

export function countPickedBets(
  picks: DraftPicks,
  bets: readonly BetKey[],
): number {
  return bets.filter((bet) => picks[bet] !== null).length;
}
