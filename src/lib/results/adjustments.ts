import type { ScoreAdjustment } from "../db/schema";

/** `score_adjustment_reason` values (§2.3). */
export const SCORE_ADJUSTMENT_REASONS = [
  "RESULT_CHANGE",
  "STREAK_CASCADE",
  "ADMIN_REOPEN",
] as const;
export type ScoreAdjustmentReason =
  (typeof SCORE_ADJUSTMENT_REASONS)[number];

export type ScoreAdjustmentDraft = {
  userId: string;
  sessionId: string;
  oldPoints: number;
  newPoints: number;
  delta: number;
  reason: ScoreAdjustmentReason;
  resultsHash: string;
};

export type ScoreSnapshot = {
  userId: string;
  pointsAwarded: number;
};

/**
 * V1.5 §3.2 — compares the stored session scores with the freshly computed
 * ones. A first score is not an adjustment; an unchanged score is idempotent.
 */
export function diffSessionScores(input: {
  sessionId: string;
  existing: readonly ScoreSnapshot[];
  next: readonly ScoreSnapshot[];
  reason: ScoreAdjustmentReason;
  resultsHash: string;
}): ScoreAdjustmentDraft[] {
  const existingByUser = new Map(
    input.existing.map((row) => [row.userId, row.pointsAwarded]),
  );

  const drafts: ScoreAdjustmentDraft[] = [];
  for (const row of input.next) {
    const oldPoints = existingByUser.get(row.userId);
    if (oldPoints === undefined) continue;
    if (oldPoints === row.pointsAwarded) continue;
    drafts.push({
      userId: row.userId,
      sessionId: input.sessionId,
      oldPoints,
      newPoints: row.pointsAwarded,
      delta: row.pointsAwarded - oldPoints,
      reason: input.reason,
      resultsHash: input.resultsHash,
    });
  }
  return drafts;
}

/** Groups every adjustment of one recalculation by player. */
export function groupAdjustmentsByUser<
  T extends { userId: string },
>(rows: readonly T[]): Map<string, T[]> {
  const grouped = new Map<string, T[]>();
  for (const row of rows) {
    const list = grouped.get(row.userId) ?? [];
    list.push(row);
    grouped.set(row.userId, list);
  }
  return grouped;
}

export type ScoreChangeMessage = {
  title: string;
  body: string;
};

/**
 * V1.5 §3.2 — generic message only: no driver name, no guessed reason.
 * One session: "de 614 à 649 pts (+35)". Several sessions (streak cascade):
 * the deltas and totals are summed.
 */
export function buildScoreChangeMessage(
  adjustments: readonly Pick<
    ScoreAdjustmentDraft,
    "oldPoints" | "newPoints" | "delta"
  >[],
): ScoreChangeMessage {
  if (adjustments.length === 0) {
    throw new Error("Cannot build a score-change message without adjustments.");
  }

  const oldPoints = adjustments.reduce((sum, row) => sum + row.oldPoints, 0);
  const newPoints = adjustments.reduce((sum, row) => sum + row.newPoints, 0);
  const delta = newPoints - oldPoints;
  const sign = delta >= 0 ? "+" : "";
  const sessionSuffix =
    adjustments.length > 1 ? ` sur ${adjustments.length} séances` : "";

  return {
    title: "Classement officiel modifié",
    body: `Ton score passe de ${oldPoints} à ${newPoints} pts (${sign}${delta})${sessionSuffix}.`,
  };
}

export function signedDelta(delta: number): string {
  return `${delta >= 0 ? "+" : ""}${delta}`;
}

export type RankedAdjustment = Pick<
  ScoreAdjustment,
  | "sessionId"
  | "oldPoints"
  | "newPoints"
  | "delta"
  | "reason"
  | "createdAtUtc"
>;
