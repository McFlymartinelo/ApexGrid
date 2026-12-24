import { describe, expect, it } from "vitest";

import {
  buildF1Snapshot,
  f1ScoringKey,
  isF1SessionOver,
  matchesF1Session,
  mergeF1Update,
  parseLapTime,
  readF1SessionInfo,
  type F1Topics,
} from "@/lib/live/f1/state";

const NUMBERS = new Map([
  ["VER", 3],
  ["NOR", 4],
  ["BOR", 5],
  ["BOT", 77],
]);

/** Shape of the real feed, reduced to the fields we read. */
function topics(overrides: F1Topics = {}): F1Topics {
  return {
    SessionInfo: {
      Key: 11436,
      Type: "Race",
      Name: "Race",
      StartDate: "2026-12-06T17:00:00",
      GmtOffset: "04:00:00",
    },
    SessionStatus: { Status: "Started" },
    DriverList: {
      "1": { Tla: "NOR" },
      "3": { Tla: "VER" },
      "5": { Tla: "BOR" },
      "77": { Tla: "BOT" },
    },
    TimingData: {
      Lines: {
        "1": {
          Position: "2",
          NumberOfLaps: 31,
          GapToLeader: "+8.790",
          IntervalToPositionAhead: { Value: "+6.475" },
          BestLapTime: { Value: "1:27.949" },
          Retired: false,
          Stopped: false,
        },
        "3": {
          Position: "1",
          NumberOfLaps: 31,
          GapToLeader: "LAP 32",
          IntervalToPositionAhead: { Value: "LAP 32" },
          BestLapTime: { Value: "1:27.335" },
          Retired: false,
          Stopped: false,
        },
        "5": {
          Position: "3",
          NumberOfLaps: 30,
          GapToLeader: "1L",
          IntervalToPositionAhead: { Value: "1L" },
          BestLapTime: { Value: "" },
          Retired: false,
          Stopped: false,
        },
        "77": {
          Position: "4",
          NumberOfLaps: 23,
          BestLapTime: { Value: "1:31.568" },
          Retired: true,
          Stopped: true,
        },
      },
    },
    TimingAppData: {
      Lines: {
        "1": {
          Stints: [
            { Compound: "SOFT", TotalLaps: 20 },
            { Compound: "MEDIUM", TotalLaps: 11 },
          ],
        },
        "3": { Stints: [{ Compound: "UNKNOWN", TotalLaps: 31 }] },
      },
    },
    LapCount: { CurrentLap: 32, TotalLaps: 58 },
    RaceControlMessages: { Messages: [] },
    ...overrides,
  };
}

describe("mergeF1Update", () => {
  it("merges nested objects without touching the other fields", () => {
    const before = { Lines: { "1": { Position: "2", Laps: 3 }, "3": {} } };
    expect(
      mergeF1Update(before, { Lines: { "1": { Position: "1" } } }),
    ).toEqual({ Lines: { "1": { Position: "1", Laps: 3 }, "3": {} } });
    expect(before.Lines["1"].Position).toBe("2");
  });

  it("patches and extends a list from an object keyed by index", () => {
    expect(
      mergeF1Update([{ laps: 1 }], { "0": { laps: 2 }, "1": { laps: 0 } }),
    ).toEqual([{ laps: 2 }, { laps: 0 }]);
  });

  it("removes the keys listed in _deleted", () => {
    expect(mergeF1Update({ a: 1, b: 2 }, { _deleted: ["a"] })).toEqual({
      b: 2,
    });
  });
});

describe("parseLapTime", () => {
  it.each([
    ["1:27.949", 87.949],
    ["58.2", 58.2],
    ["", null],
    [undefined, null],
  ])("parses %s", (value, expected) => {
    expect(parseLapTime(value)).toBe(expected);
  });
});

describe("session matching", () => {
  const startsAtUtc = new Date("2026-12-06T13:00:00Z");

  it("converts the local start with the circuit offset", () => {
    expect(readF1SessionInfo(topics())).toEqual({
      key: 11436,
      type: "RACE",
      startsAtUtc,
    });
  });

  it("supports a negative offset", () => {
    const info = readF1SessionInfo({
      SessionInfo: {
        Key: 1,
        Type: "Race",
        Name: "Sprint",
        StartDate: "2026-05-02T12:00:00",
        GmtOffset: "-04:00:00",
      },
    });
    expect(info).toEqual({
      key: 1,
      type: "SPRINT",
      startsAtUtc: new Date("2026-05-02T16:00:00Z"),
    });
  });

  it("rejects another type, another day and a missing session", () => {
    const info = readF1SessionInfo(topics());
    expect(matchesF1Session(info, { type: "RACE", startsAtUtc })).toBe(true);
    expect(matchesF1Session(info, { type: "SPRINT", startsAtUtc })).toBe(false);
    expect(
      matchesF1Session(info, {
        type: "RACE",
        startsAtUtc: new Date("2026-12-13T13:00:00Z"),
      }),
    ).toBe(false);
    expect(matchesF1Session(null, { type: "RACE", startsAtUtc })).toBe(false);
  });

  it("keeps going after the leader's flag, until the session is closed", () => {
    const over = (Status: string) =>
      isF1SessionOver(topics({ SessionStatus: { Status } }));
    expect(over("Finished")).toBe(false);
    expect(over("Finalised")).toBe(true);
    expect(over("Ends")).toBe(true);
  });
});

describe("buildF1Snapshot", () => {
  it("maps drivers by code, with gaps, tyres and laps", () => {
    const { snapshot, unknownCodes } = buildF1Snapshot(topics(), NUMBERS)!;
    expect(unknownCodes).toEqual([]);
    expect(snapshot).toMatchObject({
      currentLap: 32,
      totalLaps: 58,
      safetyCarDeployed: false,
    });
    expect(snapshot.drivers).toEqual([
      {
        driverNumber: 3,
        position: 1,
        lapsCompleted: 31,
        bestLapSec: 87.335,
        retired: false,
        gapToLeader: "—",
        interval: "—",
        tyreCompound: null,
        tyreAge: 31,
        trackProgress: null,
      },
      {
        // #1 in the feed, #4 in our database.
        driverNumber: 4,
        position: 2,
        lapsCompleted: 31,
        bestLapSec: 87.949,
        retired: false,
        gapToLeader: "+8.790",
        interval: "+6.475",
        tyreCompound: "MEDIUM",
        tyreAge: 11,
        trackProgress: null,
      },
      expect.objectContaining({
        driverNumber: 5,
        position: 3,
        gapToLeader: "+1 tr.",
        bestLapSec: null,
      }),
      expect.objectContaining({
        driverNumber: 77,
        position: null,
        retired: true,
        lapsCompleted: 23,
      }),
    ]);
  });

  it("treats a stopped car as retired", () => {
    const state = mergeF1Update(topics(), {
      TimingData: { Lines: { "5": { Stopped: true } } },
    }) as F1Topics;
    const driver = buildF1Snapshot(state, NUMBERS)!.snapshot.drivers.find(
      (entry) => entry.driverNumber === 5,
    );
    expect(driver).toMatchObject({ retired: true, position: null });
  });

  it("gives unique positions while two cars swap places", () => {
    const state = mergeF1Update(topics(), {
      TimingData: { Lines: { "1": { Position: "1" } } },
    }) as F1Topics;
    const positions = buildF1Snapshot(state, NUMBERS)!
      .snapshot.drivers.filter((driver) => !driver.retired)
      .map((driver) => driver.position);
    expect(positions).toEqual([1, 2, 3]);
  });

  it("leaves out an unknown driver without moving the others", () => {
    const { snapshot, unknownCodes } = buildF1Snapshot(
      topics(),
      new Map([["NOR", 4]]),
    )!;
    expect(unknownCodes).toEqual(["VER", "BOR", "BOT"]);
    expect(snapshot.drivers).toHaveLength(1);
    expect(snapshot.drivers[0]).toMatchObject({ driverNumber: 4, position: 2 });
  });

  it("counts a real Safety Car, not a virtual one", () => {
    const withMessage = (Message: string) =>
      buildF1Snapshot(
        topics({
          RaceControlMessages: {
            Messages: [{ Category: "SafetyCar", Message }],
          },
        }),
        NUMBERS,
      )!.snapshot.safetyCarDeployed;
    expect(withMessage("SAFETY CAR DEPLOYED")).toBe(true);
    expect(withMessage("VIRTUAL SAFETY CAR DEPLOYED")).toBe(false);
  });

  it("returns null without timing data", () => {
    expect(buildF1Snapshot({}, NUMBERS)).toBeNull();
  });
});

describe("f1ScoringKey", () => {
  const key = (patch: unknown) =>
    f1ScoringKey(
      buildF1Snapshot(mergeF1Update(topics(), patch) as F1Topics, NUMBERS)!
        .snapshot,
    );

  it("ignores gaps and laps, reacts to positions and fastest lap", () => {
    const base = key({});
    expect(
      key({
        LapCount: { CurrentLap: 33 },
        TimingData: { Lines: { "1": { GapToLeader: "+9.1", NumberOfLaps: 32 } } },
      }),
    ).toBe(base);
    expect(
      key({
        TimingData: {
          Lines: { "1": { Position: "1" }, "3": { Position: "2" } },
        },
      }),
    ).not.toBe(base);
    expect(
      key({
        TimingData: { Lines: { "1": { BestLapTime: { Value: "1:26.000" } } } },
      }),
    ).not.toBe(base);
  });
});
