import type { ClassificationCategory } from "./classification";

/** V2.2 — a player may run at most this many open challenges per race. */
export const MAX_OPEN_CHALLENGES = 5;

export const CHALLENGE_MESSAGE_MAX_LENGTH = 80;

export type ChallengeDirection = "SENT" | "RECEIVED";

/** Outcome of the duel, always relative to the challenger. */
export type ChallengeOutcome = "CHALLENGER" | "OPPONENT" | "DRAW" | "PENDING";

export type ChallengeUiState =
  | "AWAITING_YOU"
  | "AWAITING_THEM"
  | "LOCKED"
  | "EXPIRED"
  | "WON"
  | "LOST"
  | "DRAW";

/**
 * Compares the two picked drivers on the official classification.
 *
 * `PENDING` means the duel cannot be settled yet: no opponent pick, or the
 * result payload does not carry at least one of the two drivers.
 * A classified driver always beats an unclassified one (DNF, DNS, DSQ).
 */
export function resolveChallengeOutcome(input: {
  challengerDriverExternalId: string;
  opponentDriverExternalId: string | null;
  positionsByDriver: Readonly<Record<string, number | null>>;
  categoriesByDriver: Readonly<Record<string, ClassificationCategory>>;
}): ChallengeOutcome {
  const { challengerDriverExternalId: challenger, opponentDriverExternalId: opponent } =
    input;

  if (!opponent) return "PENDING";

  const positions = input.positionsByDriver;
  if (!(challenger in positions) || !(opponent in positions)) return "PENDING";

  const challengerPosition = positions[challenger] ?? null;
  const opponentPosition = positions[opponent] ?? null;

  if (challengerPosition === null && opponentPosition === null) return "DRAW";
  if (challengerPosition === null) return "OPPONENT";
  if (opponentPosition === null) return "CHALLENGER";

  if (challengerPosition === opponentPosition) return "DRAW";
  return challengerPosition < opponentPosition ? "CHALLENGER" : "OPPONENT";
}

/**
 * What the viewer sees on a challenge card.
 *
 * `locked` is the race lock instant: after it, a challenge that was never
 * answered expires instead of waiting forever.
 */
export function challengeUiState(input: {
  direction: ChallengeDirection;
  outcome: ChallengeOutcome;
  bothPicked: boolean;
  locked: boolean;
}): ChallengeUiState {
  const { direction, outcome, bothPicked, locked } = input;

  if (outcome === "DRAW") return "DRAW";
  if (outcome === "CHALLENGER") {
    return direction === "SENT" ? "WON" : "LOST";
  }
  if (outcome === "OPPONENT") {
    return direction === "SENT" ? "LOST" : "WON";
  }

  if (bothPicked) return "LOCKED";
  if (locked) return "EXPIRED";
  return direction === "SENT" ? "AWAITING_THEM" : "AWAITING_YOU";
}

export function isSettledState(state: ChallengeUiState): boolean {
  return state === "WON" || state === "LOST" || state === "DRAW";
}

/** Trims and caps the optional taunt; blank strings become `null`. */
export function normalizeChallengeMessage(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  return trimmed.length === 0
    ? null
    : trimmed.slice(0, CHALLENGE_MESSAGE_MAX_LENGTH);
}

export type ChallengeRecord = { wins: number; losses: number; draws: number };

export function countRecord(states: readonly ChallengeUiState[]): ChallengeRecord {
  const record: ChallengeRecord = { wins: 0, losses: 0, draws: 0 };
  for (const state of states) {
    if (state === "WON") record.wins += 1;
    else if (state === "LOST") record.losses += 1;
    else if (state === "DRAW") record.draws += 1;
  }
  return record;
}
