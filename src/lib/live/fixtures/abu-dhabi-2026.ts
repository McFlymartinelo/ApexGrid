import type { LiveReplayFixture, LiveReplaySnapshot } from "../replay";
import type { LiveDriverState } from "../types";

/**
 * Development fixture based on the 2026 Abu Dhabi Grand Prix grid.
 *
 * Driver numbers match the active season, so the ingestion service can map
 * them to `drivers.external_id`. Positions and lap times are a simplified,
 * accelerated progression (a real race has ~60 snapshots); this file exists
 * only to exercise the replay pipeline, SSE and UI without a paid live feed.
 *
 * V3 adds the optional live-enrichment fields (gaps, tyres, track progress) so
 * the Race Center can be validated end-to-end in replay mode.
 */

type RawDriver = Omit<
  LiveDriverState,
  "gapToLeader" | "interval" | "tyreCompound" | "tyreAge" | "trackProgress"
>;

function compoundForLap(lap: number): LiveDriverState["tyreCompound"] {
  if (lap <= 18) return "SOFT";
  if (lap <= 40) return "MEDIUM";
  return "HARD";
}

function tyreAgeForLap(lap: number): number {
  if (lap <= 18) return Math.max(1, lap);
  if (lap <= 40) return Math.max(1, lap - 18);
  return Math.max(1, lap - 40);
}

function enrich(snapshot: LiveReplaySnapshot): LiveReplaySnapshot {
  return {
    ...snapshot,
    currentLap: Math.max(
      ...snapshot.drivers.map((driver) => driver.lapsCompleted ?? 0),
    ),
    totalLaps: 58,
    drivers: snapshot.drivers.map((driver) => {
      const position = driver.position;
      const lap = driver.lapsCompleted ?? 0;
      return {
        ...driver,
        gapToLeader:
          driver.retired || position === null
            ? null
            : position === 1
              ? "—"
              : `+${(position * 1.732 - 0.5).toFixed(3)}`,
        interval:
          driver.retired || position === null
            ? null
            : position === 1
              ? "—"
              : `+${(1.2 + position * 0.31).toFixed(3)}`,
        tyreCompound: driver.retired ? null : compoundForLap(lap),
        tyreAge: driver.retired ? null : tyreAgeForLap(lap),
        trackProgress:
          driver.retired || position === null
            ? null
            : (lap * 0.017 +
                position * 0.061 +
                driver.driverNumber * 0.013) %
              1,
      } satisfies LiveDriverState;
    }),
  };
}

const rawSnapshots: { safetyCarDeployed: boolean; drivers: RawDriver[] }[] = [
  {
    safetyCarDeployed: false,
    drivers: [
      { driverNumber: 16, position: 1, lapsCompleted: 5, bestLapSec: 97.8, retired: false },
      { driverNumber: 1, position: 2, lapsCompleted: 5, bestLapSec: 97.5, retired: false },
      { driverNumber: 44, position: 3, lapsCompleted: 5, bestLapSec: 98.1, retired: false },
      { driverNumber: 63, position: 4, lapsCompleted: 5, bestLapSec: 98.4, retired: false },
      { driverNumber: 81, position: 5, lapsCompleted: 5, bestLapSec: 98.0, retired: false },
      { driverNumber: 12, position: 6, lapsCompleted: 5, bestLapSec: 98.6, retired: false },
      { driverNumber: 10, position: 7, lapsCompleted: 5, bestLapSec: 99.2, retired: false },
    ],
  },
  {
    safetyCarDeployed: true,
    drivers: [
      { driverNumber: 1, position: 1, lapsCompleted: 18, bestLapSec: 94.2, retired: false },
      { driverNumber: 16, position: 2, lapsCompleted: 18, bestLapSec: 94.5, retired: false },
      { driverNumber: 44, position: 3, lapsCompleted: 18, bestLapSec: 94.8, retired: false },
      { driverNumber: 63, position: 4, lapsCompleted: 18, bestLapSec: 95.1, retired: false },
      { driverNumber: 12, position: 5, lapsCompleted: 18, bestLapSec: 95.3, retired: false },
      { driverNumber: 81, position: 6, lapsCompleted: 18, bestLapSec: 95.0, retired: false },
      { driverNumber: 10, position: null, lapsCompleted: 8, bestLapSec: 96.4, retired: true },
    ],
  },
  {
    safetyCarDeployed: false,
    drivers: [
      { driverNumber: 1, position: 1, lapsCompleted: 32, bestLapSec: 92.1, retired: false },
      { driverNumber: 16, position: 2, lapsCompleted: 32, bestLapSec: 92.4, retired: false },
      { driverNumber: 63, position: 3, lapsCompleted: 32, bestLapSec: 92.8, retired: false },
      { driverNumber: 44, position: 4, lapsCompleted: 32, bestLapSec: 92.9, retired: false },
      { driverNumber: 12, position: 5, lapsCompleted: 32, bestLapSec: 93.2, retired: false },
      { driverNumber: 81, position: 6, lapsCompleted: 32, bestLapSec: 93.0, retired: false },
      { driverNumber: 10, position: null, lapsCompleted: 8, bestLapSec: 96.4, retired: true },
    ],
  },
  {
    safetyCarDeployed: false,
    drivers: [
      { driverNumber: 1, position: 1, lapsCompleted: 45, bestLapSec: 90.8, retired: false },
      { driverNumber: 16, position: 2, lapsCompleted: 45, bestLapSec: 91.0, retired: false },
      { driverNumber: 63, position: 3, lapsCompleted: 45, bestLapSec: 91.4, retired: false },
      { driverNumber: 44, position: 4, lapsCompleted: 45, bestLapSec: 91.5, retired: false },
      { driverNumber: 81, position: 5, lapsCompleted: 45, bestLapSec: 91.3, retired: false },
      { driverNumber: 12, position: 6, lapsCompleted: 45, bestLapSec: 91.8, retired: false },
      { driverNumber: 10, position: null, lapsCompleted: 8, bestLapSec: 96.4, retired: true },
    ],
  },
  {
    safetyCarDeployed: false,
    drivers: [
      { driverNumber: 1, position: 1, lapsCompleted: 58, bestLapSec: 89.9, retired: false },
      { driverNumber: 16, position: 2, lapsCompleted: 58, bestLapSec: 90.1, retired: false },
      { driverNumber: 44, position: 3, lapsCompleted: 58, bestLapSec: 90.3, retired: false },
      { driverNumber: 63, position: 4, lapsCompleted: 58, bestLapSec: 90.5, retired: false },
      { driverNumber: 81, position: 5, lapsCompleted: 58, bestLapSec: 90.4, retired: false },
      { driverNumber: 12, position: 6, lapsCompleted: 58, bestLapSec: 90.8, retired: false },
      { driverNumber: 10, position: null, lapsCompleted: 8, bestLapSec: 96.4, retired: true },
    ],
  },
];

export const ABU_DHABI_2026_REPLAY: LiveReplayFixture = {
  name: "Abou Dabi 2026 — rejeu simplifié",
  sessionKey: 11436,
  sessionType: "RACE",
  snapshots: rawSnapshots.map(enrich),
};
