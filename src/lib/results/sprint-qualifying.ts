import type { NormalizedFeedResult } from "../jolpica/normalize";
import { parseExtraSessionsJson } from "../practice-types";

export type SeasonDriverRef = {
  externalId: string;
  code: string;
  number: number | null;
  isActive: boolean;
};

/**
 * Sprint qualifying result, read from the OpenF1 classification that the
 * practice sync stores on the Grand Prix (Jolpica does not publish it). Null
 * until that classification is available.
 *
 * OpenF1 only knows racing numbers and three-letter codes. A driver missing
 * from the season gets an explicit unknown id, which triggers the usual alert
 * instead of silently shifting the top 3.
 */
export function sprintQualifyingFeed(
  extraSessionsJson: unknown,
  seasonDrivers: readonly SeasonDriverRef[],
): NormalizedFeedResult | null {
  const result = parseExtraSessionsJson(extraSessionsJson).find(
    (session) => session.type === "SPRINT_QUALIFYING",
  )?.result;
  if (!result || result.rows.length === 0) return null;

  // Active drivers last: they win when a code or number was reused.
  const ordered = [...seasonDrivers].sort(
    (a, b) => Number(a.isActive) - Number(b.isActive),
  );
  const byCode = new Map(
    ordered.map((driver) => [driver.code.toUpperCase(), driver.externalId]),
  );
  const byNumber = new Map<number, string>();
  for (const driver of ordered) {
    if (driver.number !== null) byNumber.set(driver.number, driver.externalId);
  }

  const rows = result.rows.map((row) => ({
    driverExternalId:
      byCode.get(row.code.toUpperCase()) ??
      (row.driverNumber === null
        ? undefined
        : byNumber.get(row.driverNumber)) ??
      `openf1:${row.driverNumber ?? row.code}`,
    position: row.position,
    status: "Finished",
    fastestLapRank: null,
  }));

  return {
    rows,
    poleDriverExternalId:
      rows.find((row) => row.position === 1)?.driverExternalId ?? null,
    fastestLapDataAvailable: false,
  };
}
