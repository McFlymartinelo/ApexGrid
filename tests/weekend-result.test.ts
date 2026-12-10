import { describe, expect, it } from "vitest";

import type { StoredResultPayload } from "@/lib/results/types";
import { buildWeekendOfficialResultView } from "@/lib/weekend";
import type { WeekendDriver } from "@/lib/weekend-types";

function driver(code: string, name: string): WeekendDriver {
  return {
    id: `id-${code}`,
    externalId: name,
    code,
    number: null,
    fullName: `${name} Driver`,
    teamName: "Team",
    teamColorHex: "#123456",
    headshotUrl: null,
    isActive: true,
  };
}

const drivers = new Map(
  [
    driver("VER", "max_verstappen"),
    driver("PIA", "piastri"),
    driver("ANT", "antonelli"),
    driver("NOR", "norris"),
    driver("HAM", "hamilton"),
  ].map((entry) => [entry.externalId, entry]),
);

const payload: StoredResultPayload = {
  sessionType: "RACE",
  poleDriverExternalId: "max_verstappen",
  fastestLapDataAvailable: true,
  rows: [
    {
      driverExternalId: "max_verstappen",
      position: 1,
      status: "Finished",
      fastestLapRank: 1,
      lapsCompleted: 58,
    },
    {
      driverExternalId: "piastri",
      position: 2,
      status: "Finished",
      fastestLapRank: 3,
      lapsCompleted: 58,
    },
    {
      driverExternalId: "antonelli",
      position: 3,
      status: "Finished",
      fastestLapRank: 2,
      lapsCompleted: 58,
    },
    {
      driverExternalId: "norris",
      position: 4,
      status: "Finished",
      fastestLapRank: 4,
      lapsCompleted: 58,
    },
    {
      driverExternalId: "hamilton",
      position: null,
      status: "Retired",
      fastestLapRank: null,
      lapsCompleted: 12,
    },
  ],
};

describe("buildWeekendOfficialResultView", () => {
  it("maps the official podium, pole, fastest lap and DNFs", () => {
    const result = buildWeekendOfficialResultView(payload, drivers);

    expect(result.podium.map((entry) => entry.driver.code)).toEqual([
      "VER",
      "PIA",
      "ANT",
    ]);
    expect(result.poleDriver?.code).toBe("VER");
    expect(result.fastestLapDriver?.code).toBe("VER");
    expect(result.nonFinishers.map((entry) => entry.code)).toEqual(["HAM"]);
  });

  it("sorts classified drivers first and exposes categories/laps", () => {
    const result = buildWeekendOfficialResultView(payload, drivers);

    expect(result.classification.map((entry) => entry.driver.code)).toEqual([
      "VER",
      "PIA",
      "ANT",
      "NOR",
      "HAM",
    ]);
    expect(result.classification.at(-1)).toMatchObject({
      position: null,
      category: "DNF",
      lapsCompleted: 12,
    });
  });
});
