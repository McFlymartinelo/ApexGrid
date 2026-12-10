import {
  buildOfficialSessionResult,
  type NormalizedResultRow,
  type OfficialSessionResult,
} from "../classification";
import type { LiveDriverState, LiveStatePayload } from "./types";

/**
 * V2 Lot C — pure live estimator.
 *
 * Turns a normalised live snapshot into the same `OfficialSessionResult` used
 * by the official scoring chain. It never reads or writes `session_scores`:
 * the live worker stores its own `live_session_scores`.
 */

export type ProvisionalResult = {
  result: OfficialSessionResult;
  /** False when a driver/position is missing or unmapped. */
  complete: boolean;
  unmappedDriverNumbers: number[];
  fastestLapDriverExternalId: string | null;
  retiredDriverExternalIds: string[];
};

function sortDrivers(
  drivers: readonly (LiveDriverState & { externalId: string })[],
): (LiveDriverState & { externalId: string })[] {
  return [...drivers].sort((a, b) => {
    const positionA = a.retired ? Number.MAX_SAFE_INTEGER : (a.position ?? Number.MAX_SAFE_INTEGER);
    const positionB = b.retired ? Number.MAX_SAFE_INTEGER : (b.position ?? Number.MAX_SAFE_INTEGER);
    if (positionA !== positionB) return positionA - positionB;
    return a.driverNumber - b.driverNumber;
  });
}

export function buildProvisionalResult(input: {
  state: LiveStatePayload;
  driverExternalIdByNumber: ReadonlyMap<number, string>;
  /** Pole of the weekend, taken from the official qualifying result. */
  poleDriverExternalId?: string | null;
}): ProvisionalResult {
  // A later snapshot of the same driver wins (MQTT updates can repeat a key).
  const byNumber = new Map<number, LiveDriverState>();
  for (const driver of input.state.drivers) {
    byNumber.set(driver.driverNumber, driver);
  }

  const unmappedDriverNumbers: number[] = [];
  const mapped: (LiveDriverState & { externalId: string })[] = [];

  for (const driver of byNumber.values()) {
    const externalId = input.driverExternalIdByNumber.get(driver.driverNumber);
    if (!externalId) {
      unmappedDriverNumbers.push(driver.driverNumber);
      continue;
    }
    mapped.push({ ...driver, externalId });
  }

  const ordered = sortDrivers(mapped);

  // The fastest lap is the fastest valid lap overall. If its author retired,
  // `buildOfficialSessionResult` keeps the rank but exposes no winner.
  const fastest = ordered
    .filter(
      (driver): driver is LiveDriverState & {
        externalId: string;
        bestLapSec: number;
      } => driver.bestLapSec !== null,
    )
    .sort(
      (a, b) =>
        a.bestLapSec - b.bestLapSec || a.driverNumber - b.driverNumber,
    )[0];

  const rows: NormalizedResultRow[] = ordered.map((driver) => ({
    driverExternalId: driver.externalId,
    position: driver.retired ? null : driver.position,
    status: driver.retired ? "Retired" : "Finished",
    fastestLapRank:
      fastest && fastest.driverNumber === driver.driverNumber ? 1 : null,
    lapsCompleted: driver.lapsCompleted,
  }));

  const result = buildOfficialSessionResult({
    sessionType: input.state.sessionType,
    rows,
    poleDriverExternalId: input.poleDriverExternalId ?? null,
    fastestLapDataAvailable: fastest !== undefined,
  });

  const positions = new Set<number>();
  let positionsComplete = true;
  for (const driver of ordered) {
    if (driver.retired) continue;
    if (
      driver.position === null ||
      !Number.isInteger(driver.position) ||
      driver.position <= 0
    ) {
      positionsComplete = false;
      continue;
    }
    if (positions.has(driver.position)) {
      positionsComplete = false;
    }
    positions.add(driver.position);
  }

  const complete =
    unmappedDriverNumbers.length === 0 &&
    ordered.length > 0 &&
    positionsComplete;

  return {
    result,
    complete,
    unmappedDriverNumbers,
    fastestLapDriverExternalId: fastest?.externalId ?? null,

    retiredDriverExternalIds: ordered
      .filter((driver) => driver.retired)
      .map((driver) => driver.externalId),
  };
}
