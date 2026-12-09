import type { SessionStatus } from "./domain";
import type { DraftPicks } from "./grid-picks";

export type PredictionVisibility = "OWNER" | "REVEALED" | "MASKED";

/**
 * §4 — Social visibility. The owner always sees their grid. Other members of
 * the same league only see it once the effective status leaves OPEN. A
 * non-member never sees picks, even after the lock.
 */
export function getPredictionVisibility(input: {
  viewerId: string | null;
  ownerId: string;
  viewerIsLeagueMember: boolean;
  effectiveStatus: SessionStatus;
}): PredictionVisibility {
  if (input.viewerId !== null && input.viewerId === input.ownerId) {
    return "OWNER";
  }
  if (!input.viewerIsLeagueMember) return "MASKED";
  return input.effectiveStatus === "OPEN" ? "MASKED" : "REVEALED";
}

export type VisiblePrediction = {
  submitted: boolean;
  /** Null while masked: the API never serialises the picks. */
  picks: DraftPicks | null;
};

export function toVisiblePrediction(
  picks: DraftPicks | null,
  visibility: PredictionVisibility,
): VisiblePrediction {
  if (!picks) return { submitted: false, picks: null };
  if (visibility === "MASKED") return { submitted: true, picks: null };
  return { submitted: true, picks };
}
