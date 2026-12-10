import { describe, expect, it } from "vitest";

import { ABU_DHABI_2026_REPLAY } from "@/lib/live/fixtures/abu-dhabi-2026";
import { getReplayFixture } from "@/lib/live/fixtures";
import { createReplaySource } from "@/lib/live/replay";

describe("createReplaySource", () => {
  const fixture = {
    name: "mini",
    sessionKey: 1,
    sessionType: "RACE" as const,
    snapshots: [
      {
        drivers: [
          {
            driverNumber: 1,
            position: 1,
            lapsCompleted: 1,
            bestLapSec: 90,
            retired: false,
          },
        ],
        safetyCarDeployed: false,
      },
      {
        drivers: [
          {
            driverNumber: 1,
            position: 1,
            lapsCompleted: 2,
            bestLapSec: 89,
            retired: false,
          },
        ],
        safetyCarDeployed: true,
      },
    ],
  };

  it("returns each snapshot in order, then null", async () => {
    const source = createReplaySource(fixture);

    await expect(source.poll()).resolves.toMatchObject({
      safetyCarDeployed: false,
    });
    await expect(source.poll()).resolves.toMatchObject({
      safetyCarDeployed: true,
    });
    await expect(source.poll()).resolves.toBeNull();
  });

  it("returns copies and can reset", async () => {
    const source = createReplaySource(fixture);
    const first = await source.poll();
    first!.drivers[0]!.lapsCompleted = 99;

    source.reset();
    const again = await source.poll();
    expect(again?.drivers[0]?.lapsCompleted).toBe(1);
  });
});

describe("Abu Dhabi 2026 fixture", () => {
  it("is registered and covers the 2026 race drivers", () => {
    expect(getReplayFixture("abu-dhabi-2026")).toBe(
      ABU_DHABI_2026_REPLAY,
    );
    expect(getReplayFixture("missing")).toBeNull();

    expect(ABU_DHABI_2026_REPLAY.sessionKey).toBe(11436);
    expect(ABU_DHABI_2026_REPLAY.snapshots).toHaveLength(5);

    const numbers = new Set(
      ABU_DHABI_2026_REPLAY.snapshots[0]!.drivers.map(
        (driver) => driver.driverNumber,
      ),
    );
    for (const expected of [1, 10, 12, 16, 44, 63, 81]) {
      expect(numbers.has(expected)).toBe(true);
    }

    const last = ABU_DHABI_2026_REPLAY.snapshots.at(-1)!;
    expect(
      last.drivers.find((driver) => driver.driverNumber === 1),
    ).toMatchObject({ position: 1, retired: false, lapsCompleted: 58 });
    expect(
      last.drivers.find((driver) => driver.driverNumber === 10),
    ).toMatchObject({ retired: true });
  });
});
