import { describe, expect, it } from "vitest";

import { buildProvisionalResult } from "@/lib/live/provisional";
import type { LiveStatePayload } from "@/lib/live/types";

const DRIVER_IDS = new Map([
  [16, "lec"],
  [1, "ver"],
  [44, "ham"],
  [18, "str"],
]);

function state(
  overrides: Partial<LiveStatePayload> = {},
): LiveStatePayload {
  return {
    capturedAtUtc: "2026-03-08T15:10:00Z",
    sessionType: "RACE",
    openf1SessionKey: 1234,
    drivers: [
      {
        driverNumber: 16,
        position: 1,
        lapsCompleted: 57,
        bestLapSec: 90.1,
        retired: false,
      },
      {
        driverNumber: 1,
        position: 2,
        lapsCompleted: 57,
        bestLapSec: 89.9,
        retired: false,
      },
      {
        driverNumber: 44,
        position: 3,
        lapsCompleted: 57,
        bestLapSec: 90.5,
        retired: false,
      },
      {
        driverNumber: 18,
        position: null,
        lapsCompleted: 10,
        bestLapSec: 91.2,
        retired: true,
      },
    ],
    safetyCarDeployed: false,
    ...overrides,
  };
}

describe("buildProvisionalResult", () => {
  it("builds the provisional podium, fastest lap and retirements", () => {
    const built = buildProvisionalResult({
      state: state(),
      driverExternalIdByNumber: DRIVER_IDS,
      poleDriverExternalId: "lec",
    });

    expect(built.complete).toBe(true);
    expect(built.unmappedDriverNumbers).toEqual([]);
    expect(built.result.podium).toEqual(["lec", "ver", "ham"]);
    expect(built.result.fastestLapWinnerDriverId).toBe("ver");
    expect(built.result.fastestLapAvailable).toBe(true);
    expect(built.fastestLapDriverExternalId).toBe("ver");
    expect(built.result.nonFinishers).toEqual(["str"]);
    expect(built.retiredDriverExternalIds).toEqual(["str"]);
    expect(built.result.categoriesByDriver).toMatchObject({
      lec: "FINISHER",
      str: "DNF",
    });
    expect(built.result.lapsCompletedByDriver).toMatchObject({
      lec: 57,
      str: 10,
    });
    expect(built.result.poleDriverExternalId).toBe("lec");
  });

  it("never awards the fastest-lap bet to a retired driver", () => {
    const built = buildProvisionalResult({
      state: state({
        drivers: [
          {
            driverNumber: 16,
            position: 1,
            lapsCompleted: 57,
            bestLapSec: 90.1,
            retired: false,
          },
          {
            driverNumber: 18,
            position: null,
            lapsCompleted: 10,
            bestLapSec: 88.0,
            retired: true,
          },
        ],
      }),
      driverExternalIdByNumber: DRIVER_IDS,
    });

    expect(built.fastestLapDriverExternalId).toBe("str");
    expect(built.result.fastestLapAvailable).toBe(true);
    expect(built.result.fastestLapWinnerDriverId).toBeNull();
  });

  it("keeps the fastest-lap line pending when no lap is known", () => {
    const built = buildProvisionalResult({
      state: state({
        drivers: [
          {
            driverNumber: 16,
            position: 1,
            lapsCompleted: 57,
            bestLapSec: null,
            retired: false,
          },
        ],
      }),
      driverExternalIdByNumber: DRIVER_IDS,
    });

    expect(built.result.fastestLapAvailable).toBe(false);
    expect(built.fastestLapDriverExternalId).toBeNull();
  });

  it("reports an incomplete state for unmapped drivers or missing positions", () => {
    const unmapped = buildProvisionalResult({
      state: state({
        drivers: [
          {
            driverNumber: 16,
            position: 1,
            lapsCompleted: 57,
            bestLapSec: 90.1,
            retired: false,
          },
          {
            driverNumber: 999,
            position: 2,
            lapsCompleted: 57,
            bestLapSec: 90.0,
            retired: false,
          },
        ],
      }),
      driverExternalIdByNumber: DRIVER_IDS,
    });
    expect(unmapped.complete).toBe(false);
    expect(unmapped.unmappedDriverNumbers).toEqual([999]);

    const missingPosition = buildProvisionalResult({
      state: state({
        drivers: [
          {
            driverNumber: 16,
            position: null,
            lapsCompleted: 57,
            bestLapSec: 90.1,
            retired: false,
          },
        ],
      }),
      driverExternalIdByNumber: DRIVER_IDS,
    });
    expect(missingPosition.complete).toBe(false);
  });

  it("reports duplicate positions as incomplete", () => {
    const built = buildProvisionalResult({
      state: state({
        drivers: [
          {
            driverNumber: 16,
            position: 1,
            lapsCompleted: 57,
            bestLapSec: 90.1,
            retired: false,
          },
          {
            driverNumber: 1,
            position: 1,
            lapsCompleted: 57,
            bestLapSec: 89.9,
            retired: false,
          },
        ],
      }),
      driverExternalIdByNumber: DRIVER_IDS,
    });
    expect(built.complete).toBe(false);
  });

  it("keeps an empty snapshot incomplete", () => {
    const built = buildProvisionalResult({
      state: state({ drivers: [] }),
      driverExternalIdByNumber: DRIVER_IDS,
    });
    expect(built.complete).toBe(false);
    expect(built.result.classificationAvailable).toBe(false);
    expect(built.result.podium).toEqual([null, null, null]);
  });
});
