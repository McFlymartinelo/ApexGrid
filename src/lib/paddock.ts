import type { OfficialSessionResult } from "./classification";
import {
  PADDOCK_CONSTANTS,
  type PaddockDnfBucket,
} from "./domain";

/**
 * V2 Lot A — pure Paddock engine.
 *
 * Everything here is deterministic and I/O-free: duel resolution, Safety-Car
 * resolution, DNF buckets and the rarity bonus. The historical OpenF1 client
 * (A3) and the worker only feed these functions.
 */

/** Classification fields needed by the duel and DNF-bucket rules. */
export type PaddockClassification = Pick<
  OfficialSessionResult,
  | "classificationAvailable"
  | "categoriesByDriver"
  | "positionsByDriver"
  | "lapsCompletedByDriver"
  | "nonFinishers"
>;

/* -------------------------------------------------------------------------- */
/* Teammate duel (§2.2)                                                       */
/* -------------------------------------------------------------------------- */

export type PaddockDuelResolution =
  | { status: "WINNER"; winnerDriverExternalId: string }
  /** Perfect tie between two unclassified drivers: no points for anyone. */
  | { status: "VOID" }
  /** The official classification cannot decide yet. */
  | { status: "PENDING" };

/**
 * §2.2 — the driver classified ahead wins. With exactly one finisher, the
 * finisher wins. With two non-finishers, the most completed laps wins; a
 * perfect tie voids the duel. Missing data keeps the question pending rather
 * than guessing.
 */
export function resolvePaddockDuel(input: {
  driverAExternalId: string;
  driverBExternalId: string;
  result: PaddockClassification;
}): PaddockDuelResolution {
  const { driverAExternalId: driverA, driverBExternalId: driverB, result } =
    input;

  if (driverA === driverB) {
    throw new Error("A Paddock duel needs two distinct drivers.");
  }
  if (!result.classificationAvailable) {
    return { status: "PENDING" };
  }

  const categoryA = result.categoriesByDriver[driverA];
  const categoryB = result.categoriesByDriver[driverB];
  if (!categoryA || !categoryB) {
    return { status: "PENDING" };
  }

  const finisherA = categoryA === "FINISHER";
  const finisherB = categoryB === "FINISHER";

  if (finisherA !== finisherB) {
    return {
      status: "WINNER",
      winnerDriverExternalId: finisherA ? driverA : driverB,
    };
  }

  if (finisherA && finisherB) {
    const positionA = result.positionsByDriver[driverA] ?? null;
    const positionB = result.positionsByDriver[driverB] ?? null;

    if (positionA !== null && positionB !== null) {
      if (positionA < positionB) {
        return { status: "WINNER", winnerDriverExternalId: driverA };
      }
      if (positionB < positionA) {
        return { status: "WINNER", winnerDriverExternalId: driverB };
      }
      // Equal positions are a data anomaly: fall through to the lap count.
    } else if (positionA !== null) {
      return { status: "WINNER", winnerDriverExternalId: driverA };
    } else if (positionB !== null) {
      return { status: "WINNER", winnerDriverExternalId: driverB };
    } else {
      return { status: "PENDING" };
    }
  }

  const lapsA = result.lapsCompletedByDriver[driverA] ?? null;
  const lapsB = result.lapsCompletedByDriver[driverB] ?? null;
  if (lapsA === null || lapsB === null) {
    return { status: "PENDING" };
  }
  if (lapsA === lapsB) {
    return { status: "VOID" };
  }

  return {
    status: "WINNER",
    winnerDriverExternalId: lapsA > lapsB ? driverA : driverB,
  };
}

/* -------------------------------------------------------------------------- */
/* Safety Car (§2.2)                                                          */
/* -------------------------------------------------------------------------- */

export type PaddockSafetyCarResolution =
  | { status: "RESOLVED"; deployed: boolean }
  | { status: "PENDING" };

/** `null` / `undefined` means the event has not been resolved yet. */
export function resolveSafetyCarDeployed(
  deployed: boolean | null | undefined,
): PaddockSafetyCarResolution {
  return typeof deployed === "boolean"
    ? { status: "RESOLVED", deployed }
    : { status: "PENDING" };
}

/** Minimal shape of an OpenF1 `race_control` message (historical feed). */
export type RaceControlMessage = {
  category?: string | null;
  message?: string | null;
  flag?: string | null;
};

const VIRTUAL_SAFETY_CAR_PATTERN = /VIRTUAL|VSC/;

/**
 * §2.2 — only a real Safety Car counts; VSC messages are ignored. The category
 * may be `SafetyCar` while the message carries the deployment text.
 */
export function isRealSafetyCarDeployment(
  message: RaceControlMessage,
): boolean {
  const category = normalizeRaceControlText(message.category);
  const text = normalizeRaceControlText(message.message);
  const flag = normalizeRaceControlText(message.flag);

  if (VIRTUAL_SAFETY_CAR_PATTERN.test(`${category} ${text} ${flag}`)) {
    return false;
  }

  return category.includes("SAFETYCAR") || text.includes("SAFETY CAR");
}

/**
 * §2.2 — true as soon as at least one real Safety Car deployment is found in
 * the session's `race_control` messages.
 */
export function detectSafetyCarDeployment(
  messages: readonly RaceControlMessage[],
): boolean {
  return messages.some(isRealSafetyCarDeployment);
}

function normalizeRaceControlText(value: string | null | undefined): string {
  return (value ?? "").toUpperCase().replace(/\s+/g, " ").trim();
}

/* -------------------------------------------------------------------------- */
/* DNF buckets (§2.2)                                                         */
/* -------------------------------------------------------------------------- */

export type PaddockDnfBucketResolution =
  | { status: "RESOLVED"; bucket: PaddockDnfBucket; count: number }
  | { status: "PENDING" };

/**
 * §2.2 — DNF + DNS + DSQ, bucketed as 0–1, 2–3 and 4+.
 */
export function dnfBucketForCount(count: number): PaddockDnfBucket {
  if (!Number.isInteger(count) || count < 0) {
    throw new Error(`Invalid non-finisher count: ${count}`);
  }
  if (count <= 1) return "0_1";
  if (count <= 3) return "2_3";
  return "4_PLUS";
}

export function resolveDnfBucket(
  result: Pick<OfficialSessionResult, "classificationAvailable" | "nonFinishers">,
): PaddockDnfBucketResolution {
  if (!result.classificationAvailable) {
    return { status: "PENDING" };
  }

  const count = new Set(result.nonFinishers).size;
  return { status: "RESOLVED", bucket: dnfBucketForCount(count), count };
}

/* -------------------------------------------------------------------------- */
/* Rarity (§2.3)                                                              */
/* -------------------------------------------------------------------------- */

/**
 * §2.3 — integer percentage of all players who answered the question and gave
 * the same answer. `chosenCount` is always part of `answerCount`.
 */
export function paddockSharePct(
  chosenCount: number,
  answerCount: number,
): number {
  if (!Number.isInteger(chosenCount) || chosenCount < 0) {
    throw new Error(`Invalid chosen answer count: ${chosenCount}`);
  }
  if (!Number.isInteger(answerCount) || answerCount <= 0) {
    throw new Error(`Invalid answer count: ${answerCount}`);
  }
  if (chosenCount > answerCount) {
    throw new Error("The chosen answer count cannot exceed the answer count.");
  }

  return Math.round((chosenCount * 100) / answerCount);
}

/** §2.3 — `Math.round(10 × (100 − share) / 100)`, between 0 and 10. */
export function paddockRarityBonus(sharePct: number): number {
  if (!Number.isInteger(sharePct) || sharePct < 0 || sharePct > 100) {
    throw new Error(`Invalid Paddock share: ${sharePct}`);
  }

  return Math.round(
    (PADDOCK_CONSTANTS.MAX_RARITY_BONUS * (100 - sharePct)) / 100,
  );
}

/** §2.3 — a correct answer is worth 10 to 20 points. */
export function paddockQuestionPoints(sharePct: number): number {
  return PADDOCK_CONSTANTS.BASE_POINTS + paddockRarityBonus(sharePct);
}

/**
 * Convenience for the worker: computes the share of `answer` among the
 * players who answered (`null` / `undefined` are ignored).
 */
export function paddockSharePctForAnswer<T>(
  answers: readonly (T | null | undefined)[],
  answer: T,
): number {
  const answered = answers.filter(
    (value): value is T => value !== null && value !== undefined,
  );
  if (answered.length === 0) {
    throw new Error("Cannot compute a share without any answer.");
  }

  const same = answered.filter((value) => value === answer).length;
  return paddockSharePct(same, answered.length);
}
