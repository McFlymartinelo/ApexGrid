import type { LiveLeaderboardSnapshot } from "./view";

/** V2 Lot C — pure live event diff (no zod, safe for the client bundle). */

export type LiveEventPayload =
  | { kind: "SAFETY_CAR"; deployed: true }
  | { kind: "RETIREMENT"; driverNumber: number; code: string }
  | {
      kind: "PODIUM_OVERTAKE";
      driverNumber: number;
      code: string;
      position: number;
    };

export type RankUpdatePayload = {
  members: LiveLeaderboardSnapshot["members"];
};

/**
 * Diffs two valid snapshots. Events are capped per update to avoid a burst of
 * messages; the SSE route also throttles the `event` channel.
 */
export function buildLiveEvents(
  previous: LiveLeaderboardSnapshot,
  current: LiveLeaderboardSnapshot,
): LiveEventPayload[] {
  const events: LiveEventPayload[] = [];

  if (
    previous.safetyCarDeployed !== true &&
    current.safetyCarDeployed === true
  ) {
    events.push({ kind: "SAFETY_CAR", deployed: true });
  }

  const previousRetired = new Set(
    previous.drivers
      .filter((driver) => driver.retired)
      .map((driver) => driver.driverNumber),
  );
  for (const driver of current.drivers) {
    if (driver.retired && !previousRetired.has(driver.driverNumber)) {
      events.push({
        kind: "RETIREMENT",
        driverNumber: driver.driverNumber,
        code: driver.code,
      });
    }
  }

  const previousPodium = new Set(
    previous.drivers
      .filter(
        (driver) =>
          !driver.retired &&
          driver.position !== null &&
          driver.position <= 3,
      )
      .map((driver) => driver.driverNumber),
  );
  for (const driver of current.drivers) {
    if (
      driver.retired ||
      driver.position === null ||
      driver.position > 3 ||
      previousPodium.has(driver.driverNumber)
    ) {
      continue;
    }
    events.push({
      kind: "PODIUM_OVERTAKE",
      driverNumber: driver.driverNumber,
      code: driver.code,
      position: driver.position,
    });
  }

  return events.slice(0, 5);
}
