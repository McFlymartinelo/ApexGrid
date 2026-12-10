import type { DraftPicks } from "./grid-picks";
import { arePredictionsRevealed } from "./session-status";

export type PredictionVisibility = "OWNER" | "REVEALED" | "MASKED";

/**
 * V1.5 §1.3 — Social visibility. The owner always sees their own grid. Other
 * members of the same league only see it once `now` reaches `reveal_at_utc`
 * (which is later than the lock for the race). A non-member never sees picks,
 * even after the reveal.
 */
export function getPredictionVisibility(input: {
  viewerId: string | null;
  ownerId: string;
  viewerIsLeagueMember: boolean;
  revealAtUtc: Date;
  now: Date;
}): PredictionVisibility {
  if (input.viewerId !== null && input.viewerId === input.ownerId) {
    return "OWNER";
  }
  if (!input.viewerIsLeagueMember) return "MASKED";
  return arePredictionsRevealed({ revealAtUtc: input.revealAtUtc }, input.now)
    ? "REVEALED"
    : "MASKED";
}

export type VisiblePrediction = {
  submitted: boolean;
  /** Null while masked: the API never serialises the picks. */
  picks: DraftPicks | null;
};

/**
 * V1.5 §1.3 — same rule for jokers and late swaps: nothing is serialised
 * before `reveal_at_utc`, not even the joker type.
 */
export function toVisibleJokers<T>(
  jokers: readonly T[],
  visibility: PredictionVisibility,
): T[] | null {
  return visibility === "MASKED" ? null : [...jokers];
}

export function toVisiblePrediction(
  picks: DraftPicks | null,
  visibility: PredictionVisibility,
): VisiblePrediction {
  if (!picks) return { submitted: false, picks: null };
  if (visibility === "MASKED") return { submitted: true, picks: null };
  return { submitted: true, picks };
}
