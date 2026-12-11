import { describe, expect, it } from "vitest";

import {
  buildCircuitBriefing,
  computeFastestLap,
  computeGridDelta,
  countRaceControl,
  normalizeCompound,
  summarizePitStops,
  summarizeStints,
  summarizeWeather,
} from "@/lib/race-intelligence/aggregate";
import {
  fetchSessionLaps,
  parseJolpicaLapTime,
} from "@/lib/race-intelligence/jolpica-blocks";
import type { DriverMeta, DriverNumberMap } from "@/lib/race-intelligence/types";

const drivers: DriverNumberMap = new Map<number, DriverMeta>([
  [
    1,
    {
      externalId: "max_verstappen",
      code: "VER",
      teamName: "Red Bull",
      teamColorHex: "#3671C6",
    },
  ],
  [
    16,
    {
      externalId: "leclerc",
      code: "LEC",
      teamName: "Ferrari",
      teamColorHex: "#E8002D",
    },
  ],
]);

describe("race-intelligence aggregators", () => {
  it("summarises weather with rain share and averages", () => {
    const summary = summarizeWeather([
      {
        date: null,
        airTempC: 20,
        trackTempC: 30,
        humidityPct: 50,
        rainfall: 0,
        windKph: 10,
      },
      {
        date: null,
        airTempC: 24,
        trackTempC: 34,
        humidityPct: 60,
        rainfall: 1,
        windKph: 14,
      },
    ]);

    expect(summary).toMatchObject({
      samples: 2,
      airTempC: 22,
      trackTempC: 32,
      humidityPct: 55,
      rainfallPct: 50,
      windKph: 12,
    });
  });

  it("returns null when no weather sample is usable", () => {
    expect(
      summarizeWeather([
        {
          date: null,
          airTempC: null,
          trackTempC: null,
          humidityPct: null,
          rainfall: null,
          windKph: null,
        },
      ]),
    ).toBeNull();
  });

  it("groups stints by driver and computes stint lengths", () => {
    const views = summarizeStints(
      [
        {
          driverNumber: 1,
          stintNumber: 1,
          lapStart: 1,
          lapEnd: 18,
          compound: "SOFT",
          tyreAgeAtStart: 0,
        },
        {
          driverNumber: 1,
          stintNumber: 2,
          lapStart: 19,
          lapEnd: 40,
          compound: "MEDIUM",
          tyreAgeAtStart: 0,
        },
      ],
      drivers,
    );

    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({
      code: "VER",
      totalLaps: 40,
      segments: [
        { compound: "SOFT", laps: 18 },
        { compound: "MEDIUM", laps: 22 },
      ],
    });
  });

  it("normalises OpenF1 tyre names", () => {
    expect(normalizeCompound("SOFT")).toBe("SOFT");
    expect(normalizeCompound("inter")).toBe("INTERMEDIATE");
    expect(normalizeCompound("unknown")).toBeNull();
  });

  it("uses stop duration first and computes the best stop", () => {
    const summary = summarizePitStops(
      [
        {
          driverNumber: 1,
          lap: 18,
          laneDurationSec: 22.4,
          stopDurationSec: 2.1,
        },
        {
          driverNumber: 16,
          lap: 20,
          laneDurationSec: 23.1,
          stopDurationSec: null,
        },
      ],
      drivers,
    );

    expect(summary).toMatchObject({
      stops: 2,
      bestSec: 2.1,
    });
    expect(summary?.averageSec).toBeCloseTo((2.1 + 23.1) / 2);
  });

  it("finds the fastest valid lap and ignores truncated times", () => {
    const fastest = computeFastestLap(
      [
        {
          driverExternalId: "max_verstappen",
          lap: 10,
          position: 1,
          timeSec: 95.2,
        },
        {
          driverExternalId: "leclerc",
          lap: 12,
          position: 2,
          timeSec: 94.8,
        },
        { driverExternalId: "leclerc", lap: 13, position: 2, timeSec: 3 },
      ],
      new Map([
        ["max_verstappen", drivers.get(1)!],
        ["leclerc", drivers.get(16)!],
      ]),
    );

    expect(fastest).toMatchObject({
      code: "LEC",
      lap: 12,
      timeSec: 94.8,
    });
  });

  it("computes grid-to-finish deltas", () => {
    const deltas = computeGridDelta(
      [
        { driverNumber: 1, position: 1, lapDurationSec: null },
        { driverNumber: 16, position: 3, lapDurationSec: null },
      ],
      [
        { driverExternalId: "max_verstappen", position: 2 },
        { driverExternalId: "leclerc", position: 1 },
      ],
      drivers,
    );

    expect(deltas[0]).toMatchObject({ code: "VER", delta: -1 });
    expect(deltas[1]).toMatchObject({ code: "LEC", delta: 2 });
  });

  it("counts a real Safety Car but not a VSC", () => {
    const summary = countRaceControl([
      {
        category: "SafetyCar",
        message: "SAFETY CAR DEPLOYED",
        flag: null,
        date: null,
      },
      {
        category: "SafetyCar",
        message: "VIRTUAL SAFETY CAR DEPLOYED",
        flag: null,
        date: null,
      },
      {
        category: "Flag",
        message: "RED FLAG",
        flag: "RED",
        date: null,
      },
    ]);

    expect(summary).toMatchObject({
      messages: 3,
      safetyCars: 1,
      vsc: 1,
      redFlags: 1,
    });
  });

  it("builds a circuit briefing from several editions", () => {
    const briefing = buildCircuitBriefing({
      editions: [
        {
          weather: [
            {
              date: null,
              airTempC: 20,
              trackTempC: 30,
              humidityPct: 50,
              rainfall: 0,
              windKph: 10,
            },
          ],
          stints: [
            {
              driverNumber: 1,
              stintNumber: 1,
              lapStart: 1,
              lapEnd: 20,
              compound: "SOFT",
              tyreAgeAtStart: 0,
            },
          ],
          pit: [
            {
              driverNumber: 1,
              lap: 20,
              laneDurationSec: 22,
              stopDurationSec: 2.2,
            },
          ],
          overtakes: [
            {
              overtakingDriverNumber: 1,
              overtakenDriverNumber: 16,
              position: 1,
              date: null,
            },
          ],
        },
        {
          weather: [],
          stints: [],
          pit: [],
          overtakes: [],
        },
      ],
    });

    expect(briefing).toMatchObject({
      editions: 2,
      overtakesPerRace: 0.5,
      pitStopsPerDriver: 1,
      tyres: [{ compound: "SOFT", avgLaps: 20, sharePct: 100 }],
    });
    expect(briefing.weather?.airTempC).toBe(20);
  });
});

describe("Jolpica lap pagination", () => {
  it("parses minute-based lap times", () => {
    expect(parseJolpicaLapTime("1:41.712")).toBeCloseTo(101.712);
    expect(parseJolpicaLapTime("41.712")).toBeCloseTo(41.712);
    expect(parseJolpicaLapTime("")).toBeNull();
    expect(parseJolpicaLapTime("abc")).toBeNull();
  });

  it("merges pages split in the middle of a lap and dedupes", async () => {
    let calls = 0;
    const pages = [
      {
        MRData: {
          limit: "2",
          offset: "0",
          total: "5",
          LapTable: {
            Races: [
              {
                Laps: [
                  {
                    number: "1",
                    Timings: [
                      { driverId: "VER", position: "1", time: "1:30.000" },
                      { driverId: "LEC", position: "2", time: "1:30.500" },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      {
        MRData: {
          limit: "2",
          offset: "2",
          total: "5",
          LapTable: {
            Races: [
              {
                Laps: [
                  {
                    number: "1",
                    Timings: [
                      { driverId: "VER", position: "1", time: "1:30.000" },
                    ],
                  },
                  {
                    number: "2",
                    Timings: [
                      { driverId: "LEC", position: "2", time: "1:31.000" },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
      {
        MRData: {
          limit: "2",
          offset: "5",
          total: "5",
          LapTable: { Races: [] },
        },
      },
    ];

    const laps = await fetchSessionLaps(2026, 1, async () => {
      const page = pages[calls] ?? pages[pages.length - 1]!;
      calls += 1;
      return page as never;
    });

    expect(calls).toBe(3);
    expect(laps).toHaveLength(3);
    expect(
      laps.find(
        (lap) => lap.driverExternalId === "LEC" && lap.lap === 2,
      ),
    ).toMatchObject({ timeSec: 91 });
  });
});
