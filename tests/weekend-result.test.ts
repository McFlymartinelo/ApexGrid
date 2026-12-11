import { describe, expect, it } from "vitest";

import type { StoredResultPayload } from "@/lib/results/types";
import {
  buildWeekendOfficialResultView,
  parseWeekendExtraSessions,
} from "@/lib/weekend";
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

describe("parseWeekendExtraSessions", () => {
  it("keeps valid free-practice entries sorted by start time", () => {
    expect(
      parseWeekendExtraSessions([
        {
          type: "FP2",
          startsAtUtc: "2026-07-24T15:00:00.000Z",
          endsAtUtc: "2026-07-24T16:00:00.000Z",
        },
        {
          type: "FP1",
          startsAtUtc: "2026-07-24T11:30:00.000Z",
          endsAtUtc: "2026-07-24T12:30:00.000Z",
        },
      ]).map((session) => session.type),
    ).toEqual(["FP1", "FP2"]);
  });

  it("drops unknown types, malformed times and inverted ranges", () => {
    expect(
      parseWeekendExtraSessions([
        { type: "FP4", startsAtUtc: "2026-07-24T11:30:00.000Z" },
        { type: "FP1", startsAtUtc: "not-a-date", endsAtUtc: "2026-07-24T12:30:00.000Z" },
        {
          type: "FP3",
          startsAtUtc: "2026-07-25T10:30:00.000Z",
          endsAtUtc: "2026-07-25T09:30:00.000Z",
        },
      ]),
    ).toEqual([]);
  });

  it("returns an empty list for a missing payload", () => {
    expect(parseWeekendExtraSessions(null)).toEqual([]);
    expect(parseWeekendExtraSessions({})).toEqual([]);
  });
});

describe("parseWeekendExtraSessions results", () => {
  it("attaches the driver headshot to practice rows by car number", () => {
    const [session] = parseWeekendExtraSessions(
      [
        {
          type: "FP1",
          startsAtUtc: "2026-03-06T01:30:00.000Z",
          endsAtUtc: "2026-03-06T02:30:00.000Z",
          result: {
            sessionKey: 11227,
            fetchedAtUtc: "2026-03-06T02:40:00.000Z",
            rows: [
              {
                position: 1,
                driverNumber: 1,
                code: "VER",
                fullName: "Max VERSTAPPEN",
                teamName: "Red Bull",
                teamColorHex: "#3671C6",
                bestLapSeconds: 80.267,
                gapSeconds: 0,
                laps: 33,
                compounds: [{ compound: "SOFT", laps: 20 }],
              },
            ],
          },
        },
      ],
      new Map([[1, "https://example.com/ver.png"]]),
    );

    expect(session?.result?.sessionKey).toBe(11227);
    expect(session?.result?.rows[0]?.headshotUrl).toBe(
      "https://example.com/ver.png",
    );
  });
});
