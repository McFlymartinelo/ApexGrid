import { describe, expect, it } from "vitest";

import {
  buildOfficialSessionResult,
  classifyStatus,
  isDnfBetWinner,
  isFinisher,
  isKnownStatus,
  type NormalizedResultRow,
} from "@/lib/classification";

function row(
  driverExternalId: string,
  position: number | null,
  status = "Finished",
  fastestLapRank: number | null = null,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank };
}

describe("classifyStatus (§2.4)", () => {
  it.each([
    ["Finished", "FINISHER"],
    ["Lapped", "FINISHER"],
    ["+1 Lap", "FINISHER"],
    ["+2 Laps", "FINISHER"],
    ["  Finished  ", "FINISHER"],
  ] as const)("maps %s to %s", (status, expected) => {
    expect(classifyStatus(status)).toBe(expected);
  });

  it("maps disqualified and did-not-start statuses", () => {
    expect(classifyStatus("Disqualified")).toBe("DSQ");
    expect(classifyStatus("Did not start")).toBe("DNS");
  });

  it.each([
    "Retired",
    "Accident",
    "Collision damage",
    "Power unit",
    "Did not qualify",
    "",
  ])("treats the unknown or non-finish status %s as DNF", (status) => {
    expect(classifyStatus(status)).toBe("DNF");
  });

  it("distinguishes known from unknown statuses", () => {
    expect(isKnownStatus("Finished")).toBe(true);
    expect(isKnownStatus("Did not start")).toBe(true);
    expect(isKnownStatus("Power unit")).toBe(false);
  });

  it("awards the DNF bet on DNF, DNS and DSQ only", () => {
    expect(isFinisher("FINISHER")).toBe(true);
    expect(isDnfBetWinner("DNF")).toBe(true);
    expect(isDnfBetWinner("DNS")).toBe(true);
    expect(isDnfBetWinner("DSQ")).toBe(true);
    expect(isDnfBetWinner("FINISHER")).toBe(false);
  });
});

describe("buildOfficialSessionResult", () => {
  const raceRows = [
    row("LEC", 1, "Finished", 3),
    row("VER", 2, "Finished", 2),
    row("NOR", 3, "Finished", 1),
    row("STR", 4, "Retired", 4),
    row("GAS", 5, "Disqualified", 5),
    row("BOR", 6, "Did not start"),
    row("HUL", 7, "Lapped"),
    row("TSU", 8, "+1 Lap"),
    row("XXX", 9, "Power unit"),
  ];

  it("builds the podium, DNF list, fastest lap and unknown statuses", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: raceRows,
      poleDriverExternalId: "LEC",
    });

    expect(result.podium).toEqual(["LEC", "VER", "NOR"]);
    expect(result.poleDriverExternalId).toBe("LEC");
    expect(result.nonFinishers).toEqual(["STR", "GAS", "BOR", "XXX"]);
    expect(result.fastestLapAvailable).toBe(true);
    expect(result.fastestLapWinnerDriverId).toBe("NOR");
    expect(result.classificationAvailable).toBe(true);
    expect(result.unknownStatuses).toEqual(["Power unit"]);
  });

  it("does not award fastest lap to a non-finisher ranked 1", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [
        row("LEC", 1, "Finished", 2),
        row("STR", 2, "Retired", 1),
        row("NOR", 3, "Finished", 3),
      ],
      poleDriverExternalId: "LEC",
    });

    expect(result.fastestLapWinnerDriverId).toBeNull();
    expect(result.fastestLapAvailable).toBe(true);
  });

  it("reports missing fastest-lap data instead of a false winner", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("LEC", 1), row("VER", 2), row("NOR", 3)],
    });
    expect(result.fastestLapAvailable).toBe(false);
    expect(result.fastestLapWinnerDriverId).toBeNull();
  });

  it("derives the qualifying pole from its own classification", () => {
    const result = buildOfficialSessionResult({
      sessionType: "QUALIFYING",
      rows: [row("LEC", 1), row("VER", 2), row("NOR", 3)],
    });
    expect(result.poleDriverExternalId).toBe("LEC");
  });

  it("never infers the sprint pole from the sprint winner", () => {
    const sprintRows = [
      row("RUS", 1),
      row("LEC", 2),
      row("HAM", 3),
    ];

    const withoutPole = buildOfficialSessionResult({
      sessionType: "SPRINT",
      rows: sprintRows,
    });
    expect(withoutPole.poleDriverExternalId).toBeNull();

    const withShootoutPole = buildOfficialSessionResult({
      sessionType: "SPRINT",
      rows: sprintRows,
      poleDriverExternalId: "LEC",
    });
    expect(withShootoutPole.poleDriverExternalId).toBe("LEC");
  });

  it("handles an empty classification as unavailable", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [],
      poleDriverExternalId: "LEC",
    });
    expect(result.podium).toEqual([null, null, null]);
    expect(result.classificationAvailable).toBe(false);
    expect(result.fastestLapAvailable).toBe(false);
    expect(result.nonFinishers).toEqual([]);
  });

  it("deduplicates repeated drivers in the DNF list", () => {
    const result = buildOfficialSessionResult({
      sessionType: "RACE",
      rows: [row("STR", 4, "Retired"), row("STR", 4, "Accident")],
    });
    expect(result.nonFinishers).toEqual(["STR"]);
  });
});
