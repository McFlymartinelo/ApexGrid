import { describe, expect, it } from "vitest";

import {
  buildOfficialSessionResult,
  type NormalizedResultRow,
} from "@/lib/classification";
import {
  detectSafetyCarDeployment,
  dnfBucketForCount,
  isRealSafetyCarDeployment,
  paddockQuestionPoints,
  paddockRarityBonus,
  paddockSharePct,
  paddockSharePctForAnswer,
  resolveDnfBucket,
  resolvePaddockDuel,
  resolveSafetyCarDeployed,
} from "@/lib/paddock";

function row(
  driverExternalId: string,
  position: number | null,
  status: string,
  lapsCompleted: number | null = 57,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank: null, lapsCompleted };
}

const raceResult = buildOfficialSessionResult({
  sessionType: "RACE",
  poleDriverExternalId: "LEC",
  rows: [
    row("LEC", 1, "Finished", 57),
    row("VER", 2, "Finished", 57),
    row("STR", null, "Retired", 12),
    row("GAS", null, "Retired", 12),
    row("BOR", null, "Disqualified", 30),
    row("HAM", null, "Did not start", 0),
  ],
});

describe("resolvePaddockDuel (§2.2)", () => {
  it("gives the duel to the teammate classified ahead", () => {
    expect(
      resolvePaddockDuel({
        driverAExternalId: "LEC",
        driverBExternalId: "VER",
        result: raceResult,
      }),
    ).toEqual({ status: "WINNER", winnerDriverExternalId: "LEC" });
  });

  it("gives the duel to the only finisher, even against more laps", () => {
    expect(
      resolvePaddockDuel({
        driverAExternalId: "LEC",
        driverBExternalId: "BOR",
        result: raceResult,
      }),
    ).toEqual({ status: "WINNER", winnerDriverExternalId: "LEC" });
  });

  it("uses completed laps when neither driver is classified", () => {
    expect(
      resolvePaddockDuel({
        driverAExternalId: "STR",
        driverBExternalId: "BOR",
        result: raceResult,
      }),
    ).toEqual({ status: "WINNER", winnerDriverExternalId: "BOR" });
  });

  it("voids the duel on a perfect tie between non-finishers", () => {
    expect(
      resolvePaddockDuel({
        driverAExternalId: "STR",
        driverBExternalId: "GAS",
        result: raceResult,
      }),
    ).toEqual({ status: "VOID" });
  });

  it("stays pending when the classification is unavailable", () => {
    const pending = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [],
    });
    expect(
      resolvePaddockDuel({
        driverAExternalId: "LEC",
        driverBExternalId: "VER",
        result: pending,
      }),
    ).toEqual({ status: "PENDING" });
  });

  it("stays pending when a driver or a lap count is missing", () => {
    expect(
      resolvePaddockDuel({
        driverAExternalId: "LEC",
        driverBExternalId: "XXX",
        result: raceResult,
      }),
    ).toEqual({ status: "PENDING" });

    const noLaps = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        { driverExternalId: "STR", position: null, status: "Retired", fastestLapRank: null },
        { driverExternalId: "GAS", position: null, status: "Retired", fastestLapRank: null },
      ],
    });
    expect(
      resolvePaddockDuel({
        driverAExternalId: "STR",
        driverBExternalId: "GAS",
        result: noLaps,
      }),
    ).toEqual({ status: "PENDING" });
  });

  it("rejects a duel between the same driver twice", () => {
    expect(() =>
      resolvePaddockDuel({
        driverAExternalId: "LEC",
        driverBExternalId: "LEC",
        result: raceResult,
      }),
    ).toThrow(/distinct/i);
  });
});

describe("Safety Car (§2.2)", () => {
  it("ignores virtual Safety Cars", () => {
    expect(
      isRealSafetyCarDeployment({ message: "VIRTUAL SAFETY CAR DEPLOYED" }),
    ).toBe(false);
    expect(isRealSafetyCarDeployment({ message: "VSC ENDING" })).toBe(false);
    expect(
      isRealSafetyCarDeployment({
        category: "SafetyCar",
        message: "VIRTUAL SAFETY CAR DEPLOYED",
      }),
    ).toBe(false);
  });

  it("detects a real Safety Car, whatever the OpenF1 field", () => {
    expect(isRealSafetyCarDeployment({ message: "SAFETY CAR DEPLOYED" })).toBe(
      true,
    );
    expect(
      isRealSafetyCarDeployment({
        category: "SafetyCar",
        message: "SAFETY CAR IN THIS LAP",
      }),
    ).toBe(true);
    expect(
      detectSafetyCarDeployment([
        { message: "VIRTUAL SAFETY CAR DEPLOYED" },
        { message: "SAFETY CAR DEPLOYED" },
      ]),
    ).toBe(true);
    expect(
      detectSafetyCarDeployment([{ message: "VIRTUAL SAFETY CAR DEPLOYED" }]),
    ).toBe(false);
  });

  it("stays pending until the event is resolved", () => {
    expect(resolveSafetyCarDeployed(null)).toEqual({ status: "PENDING" });
    expect(resolveSafetyCarDeployed(undefined)).toEqual({ status: "PENDING" });
    expect(resolveSafetyCarDeployed(false)).toEqual({
      status: "RESOLVED",
      deployed: false,
    });
  });
});

describe("DNF buckets (§2.2)", () => {
  it("maps the counts to the 0–1, 2–3 and 4+ buckets", () => {
    expect(dnfBucketForCount(0)).toBe("0_1");
    expect(dnfBucketForCount(1)).toBe("0_1");
    expect(dnfBucketForCount(2)).toBe("2_3");
    expect(dnfBucketForCount(3)).toBe("2_3");
    expect(dnfBucketForCount(4)).toBe("4_PLUS");
    expect(dnfBucketForCount(9)).toBe("4_PLUS");
  });

  it("counts each non-finisher once", () => {
    expect(
      resolveDnfBucket({
        classificationAvailable: true,
        nonFinishers: ["STR", "GAS", "STR", "BOR", "HAM"],
      }),
    ).toEqual({ status: "RESOLVED", bucket: "4_PLUS", count: 4 });
  });

  it("stays pending without a classification", () => {
    expect(
      resolveDnfBucket({
        classificationAvailable: false,
        nonFinishers: [],
      }),
    ).toEqual({ status: "PENDING" });
  });
});

describe("rarity (§2.3)", () => {
  it("applies the documented bonus at 0 %, 50 % and 100 %", () => {
    expect(paddockRarityBonus(0)).toBe(10);
    expect(paddockQuestionPoints(0)).toBe(20);
    expect(paddockRarityBonus(50)).toBe(5);
    expect(paddockQuestionPoints(50)).toBe(15);
    expect(paddockRarityBonus(100)).toBe(0);
    expect(paddockQuestionPoints(100)).toBe(10);
  });

  it("rounds the share as an integer percentage", () => {
    expect(paddockSharePct(2, 3)).toBe(67);
    expect(paddockQuestionPoints(67)).toBe(13);
    expect(paddockSharePct(1, 1)).toBe(100);
    expect(paddockQuestionPoints(100)).toBe(10);
  });

  it("ignores players who did not answer", () => {
    expect(
      paddockSharePctForAnswer([true, true, false, null, undefined], true),
    ).toBe(67);
    expect(paddockSharePctForAnswer([false, null], false)).toBe(100);
  });

  it("rejects invalid counts", () => {
    expect(() => paddockSharePct(2, 1)).toThrow(/cannot exceed/i);
    expect(() => paddockSharePct(0, 0)).toThrow(/answer count/i);
    expect(() => paddockRarityBonus(101)).toThrow(/share/i);
    expect(() => paddockSharePctForAnswer([null], true)).toThrow(/answer/i);
  });
});
