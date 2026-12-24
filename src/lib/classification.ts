import { isQualifyingSession, type SessionType } from "./domain";

/**
 * Classification of a Jolpica `status` string (§2.4).
 *
 * Frozen mapping:
 *   FINISHER : "Finished", "Lapped", "+N Lap(s)"
 *   DSQ      : "Disqualified"
 *   DNS      : "Did not start"
 *   DNF      : everything else (engine failure, accident, …)
 *
 * Unknown statuses are deliberately mapped to DNF. `isKnownStatus` lets the
 * worker log an alert without polluting this pure module with I/O.
 */
export type ClassificationCategory = "FINISHER" | "DSQ" | "DNS" | "DNF";

const LAPPED_PATTERN = /^\+\d+\s+laps?$/i;

/**
 * Generic DNF statuses that must not raise an "unknown status" alert.
 * Detailed mechanical reasons (e.g. "Power unit") stay out of this list on
 * purpose: they are still DNF, but the worker logs them once for monitoring.
 */
const KNOWN_DNF_STATUSES = new Set([
  "retired",
  "accident",
  "collision",
  "collision damage",
  "spun off",
]);


export function classifyStatus(rawStatus: string): ClassificationCategory {
  const status = rawStatus.trim();
  const normalized = status.toLowerCase();

  if (normalized === "finished" || normalized === "lapped") {
    return "FINISHER";
  }
  if (LAPPED_PATTERN.test(status)) {
    return "FINISHER";
  }
  if (normalized === "disqualified") {
    return "DSQ";
  }
  if (normalized === "did not start") {
    return "DNS";
  }
  return "DNF";
}

export function isKnownStatus(rawStatus: string): boolean {
  const status = rawStatus.trim();
  const normalized = status.toLowerCase();
  return (
    normalized === "finished" ||
    normalized === "lapped" ||
    normalized === "disqualified" ||
    normalized === "did not start" ||
    LAPPED_PATTERN.test(status) ||
    KNOWN_DNF_STATUSES.has(normalized)
  );
}

export function isFinisher(category: ClassificationCategory): boolean {
  return category === "FINISHER";
}

/** §2.4 — the DNF bet wins on DNF, DNS and DSQ. */
export function isDnfBetWinner(category: ClassificationCategory): boolean {
  return category !== "FINISHER";
}

/* -------------------------------------------------------------------------- */
/* Normalised result rows → official session result                           */
/* -------------------------------------------------------------------------- */

/** Minimal shape produced by the Jolpica normaliser (Phase 6). */
export type NormalizedResultRow = {
  driverExternalId: string;
  /** Official classification position (1-based), null when unclassified. */
  position: number | null;
  /** Raw Jolpica status, e.g. "Finished", "Disqualified". */
  status: string;
  /** Jolpica `FastestLap.rank`, null when absent (sprint, qualifying). */
  fastestLapRank: number | null;
  /**
   * V1.5 §3.4 — laps completed, used by LE_CHAT_NOIR. Null when the feed (or a
   * manual result) does not provide it.
   */
  lapsCompleted?: number | null;
};

export type OfficialPodium = readonly [
  string | null,
  string | null,
  string | null,
];

export type OfficialSessionResult = {
  sessionType: SessionType;
  /** Official positions 1–3. Null entries mean the result is incomplete. */
  podium: OfficialPodium;
  /** Pole reference of the session (§2.2); null means "not available yet". */
  poleDriverExternalId: string | null;
  /** True when the feed carried fastest-lap ranks (race only). */
  fastestLapAvailable: boolean;
  /** Rank 1 **and** finisher, otherwise null (§2.4). */
  fastestLapWinnerDriverId: string | null;
  /** Drivers classified DNF, DNS or DSQ. */
  nonFinishers: readonly string[];
  /** Official position (1-based) per driver; null when unclassified. */
  positionsByDriver: Readonly<Record<string, number | null>>;
  /** V1.5 §3.4 — normalised category per driver. */
  categoriesByDriver: Readonly<Record<string, ClassificationCategory>>;
  /** V1.5 §3.4 — laps completed per driver (null when unknown). */
  lapsCompletedByDriver: Readonly<Record<string, number | null>>;
  /** False when no classification rows were provided at all. */
  classificationAvailable: boolean;
  /** Raw statuses outside the frozen table, for the worker's alert log. */
  unknownStatuses: readonly string[];
};

export type BuildSessionResultInput = {
  sessionType: SessionType;
  rows: readonly NormalizedResultRow[];
  /**
   * Required for SPRINT (shootout P1) and RACE (qualifying P1).
   * Ignored for both qualifyings, whose pole is derived from position 1.
   */
  poleDriverExternalId?: string | null;
  /**
   * Overrides the automatic detection. Set false when the feed did not
   * include fastest-lap data yet, so scoring stays pending instead of 0.
   */
  fastestLapDataAvailable?: boolean;
};

/**
 * Builds the immutable reference result used by the scoring engine.
 * Never infers a sprint pole from the sprint winner: it comes from sprint
 * qualifying, or from the admin (§2.2).
 */
export function buildOfficialSessionResult(
  input: BuildSessionResultInput,
): OfficialSessionResult {
  const { sessionType, rows } = input;

  const byPosition = new Map<number, string>();
  for (const row of rows) {
    if (
      row.position !== null &&
      Number.isInteger(row.position) &&
      row.position >= 1 &&
      row.position <= 3 &&
      !byPosition.has(row.position)
    ) {
      byPosition.set(row.position, row.driverExternalId);
    }
  }

  const podium: OfficialPodium = [
    byPosition.get(1) ?? null,
    byPosition.get(2) ?? null,
    byPosition.get(3) ?? null,
  ];

  const nonFinishers: string[] = [];
  const unknownStatuses = new Set<string>();
  const categoriesByDriver: Record<string, ClassificationCategory> = {};
  const lapsCompletedByDriver: Record<string, number | null> = {};
  const positionsByDriver: Record<string, number | null> = {};

  for (const row of rows) {
    positionsByDriver[row.driverExternalId] =
      row.position !== null &&
      Number.isInteger(row.position) &&
      row.position >= 1
        ? row.position
        : null;

    const category = classifyStatus(row.status);
    categoriesByDriver[row.driverExternalId] = category;
    lapsCompletedByDriver[row.driverExternalId] =
      typeof row.lapsCompleted === "number" &&
      Number.isInteger(row.lapsCompleted) &&
      row.lapsCompleted >= 0
        ? row.lapsCompleted
        : null;

    if (!isFinisher(category)) {
      if (!nonFinishers.includes(row.driverExternalId)) {
        nonFinishers.push(row.driverExternalId);
      }
    }
    if (!isKnownStatus(row.status)) {
      unknownStatuses.add(row.status.trim());
    }
  }

  const fastestLapAvailable =
    input.fastestLapDataAvailable ??
    rows.some(
      (row) => row.fastestLapRank !== null && row.fastestLapRank !== undefined,
    );

  const fastestLapWinner =
    rows.find(
      (row) =>
        row.fastestLapRank === 1 &&
        isFinisher(classifyStatus(row.status)),
    )?.driverExternalId ?? null;

  const poleDriverExternalId =
    isQualifyingSession(sessionType)
      ? (podium[0] ?? input.poleDriverExternalId ?? null)
      : (input.poleDriverExternalId ?? null);

  return {
    sessionType,
    podium,
    poleDriverExternalId,
    fastestLapAvailable,
    fastestLapWinnerDriverId: fastestLapWinner,
    nonFinishers,
    positionsByDriver,
    categoriesByDriver,
    lapsCompletedByDriver,
    classificationAvailable: rows.length > 0,
    unknownStatuses: [...unknownStatuses],
  };
}
