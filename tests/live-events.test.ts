import { describe, expect, it } from "vitest";

import { buildLiveEvents } from "@/lib/live/events";
import type {
  LiveDriverView,
  LiveLeaderboardSnapshot,
} from "@/lib/live/view";

function driver(
  driverNumber: number,
  position: number | null,
  retired = false,
): LiveDriverView {
  return {
    driverNumber,
    code: `D${driverNumber}`,
    fullName: `Driver ${driverNumber}`,
    teamName: "Team",
    teamColorHex: "#000000",
    position,
    lapsCompleted: retired ? 10 : 50,
    bestLapSec: null,
    retired,
    gapToLeader: null,
    interval: null,
    tyreCompound: null,
    tyreAge: null,
    trackProgress: null,
  };
}

function snapshot(
  overrides: Partial<LiveLeaderboardSnapshot> = {},
): LiveLeaderboardSnapshot {
  return {
    sessionId: "session",
    leagueId: "league",
    sessionType: "RACE",
    status: "LIVE",
    health: "OK",
    version: 1,
    capturedAtUtc: null,
    safetyCarDeployed: false,
    currentLap: null,
    totalLaps: null,
    members: [],
    drivers: [
      driver(1, 1),
      driver(2, 2),
      driver(3, 3),
      driver(4, 4),
    ],
    ...overrides,
  };
}

describe("buildLiveEvents", () => {
  it("emits a Safety Car event only on the false→true transition", () => {
    expect(
      buildLiveEvents(
        snapshot({ safetyCarDeployed: false }),
        snapshot({ safetyCarDeployed: true }),
      ),
    ).toEqual([{ kind: "SAFETY_CAR", deployed: true }]);

    expect(
      buildLiveEvents(
        snapshot({ safetyCarDeployed: true }),
        snapshot({ safetyCarDeployed: true }),
      ),
    ).toEqual([]);
  });

  it("emits a retirement once and a podium overtake when a driver enters top 3", () => {
    const previous = snapshot();
    const current = snapshot({
      drivers: [
        driver(1, 1),
        driver(2, 2),
        driver(3, null, true),
        driver(4, 3),
        driver(5, 5),
      ],
    });

    expect(buildLiveEvents(previous, current)).toEqual([
      { kind: "RETIREMENT", driverNumber: 3, code: "D3" },
      { kind: "PODIUM_OVERTAKE", driverNumber: 4, code: "D4", position: 3 },
    ]);
  });

  it("caps a burst to 5 events", () => {
    const previous = snapshot({ drivers: [] });
    const current = snapshot({
      drivers: Array.from({ length: 10 }, (_, index) =>
        driver(index + 1, null, true),
      ),
    });
    expect(buildLiveEvents(previous, current)).toHaveLength(5);
  });
});
