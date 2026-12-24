import { describe, expect, it } from "vitest";

import {
  createRandom,
  penalizeWinner,
  simulateRace,
  simulateTimedSession,
  toLiveSnapshot,
  toRacePayload,
  type SimDriver,
} from "../scripts/lib/race-simulator";
import { buildOfficialSessionResult } from "../src/lib/classification";
import { buildProvisionalResult } from "../src/lib/live/provisional";
import { liveStatePayloadSchema } from "../src/lib/live/types";

const drivers: SimDriver[] = Array.from({ length: 22 }, (_, index) => ({
  externalId: `driver_${index + 1}`,
  number: index + 1,
}));

function race(seed: number) {
  const random = createRandom(seed);
  return simulateRace({
    type: "RACE",
    grid: simulateTimedSession(drivers, random),
    paceOrder: drivers,
    totalLaps: 57,
    retirements: 3,
    safetyCar: true,
    random,
  });
}

describe("race simulator", () => {
  it("is deterministic for a given seed", () => {
    expect(race(7)).toEqual(race(7));
    expect(race(7).finishers).not.toEqual(race(8).finishers);
  });

  it("classifies every driver exactly once", () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const result = race(seed);
      expect(result.finishers).toHaveLength(19);
      expect(result.retired).toHaveLength(3);
      const all = [
        ...result.finishers,
        ...result.retired.map((item) => item.driver),
      ].map((driver) => driver.number);
      expect(new Set(all).size).toBe(22);
    }
  });

  it("ends the live feed on exactly the official classification", () => {
    const numbers = new Map(
      drivers.map((driver) => [driver.number, driver.externalId]),
    );
    for (let seed = 1; seed <= 30; seed += 1) {
      const result = race(seed);
      const payload = toRacePayload(result, "driver_1");
      const official = buildOfficialSessionResult(payload);

      for (const lap of [1, 20, 57]) {
        const state = liveStatePayloadSchema.parse({
          capturedAtUtc: new Date(0).toISOString(),
          sessionType: "RACE",
          openf1SessionKey: null,
          ...toLiveSnapshot(result, lap),
        });
        const live = buildProvisionalResult({
          state,
          driverExternalIdByNumber: numbers,
          poleDriverExternalId: "driver_1",
        });
        expect(live.complete).toBe(true);
        if (lap === 57) {
          expect(live.result.positionsByDriver).toEqual(
            official.positionsByDriver,
          );
          expect(live.result.fastestLapWinnerDriverId).toBe(
            official.fastestLapWinnerDriverId,
          );
          expect(official.fastestLapWinnerDriverId).not.toBeNull();
        }
      }
    }
  });

  it("swaps the first two drivers after a penalty", () => {
    const before = toRacePayload(race(3), "driver_1");
    const after = penalizeWinner(before);
    const podium = (payload: typeof before) =>
      buildOfficialSessionResult(payload).podium;
    const [first, second, third] = podium(before);
    expect(podium(after)).toEqual([second, first, third]);
  });
});
