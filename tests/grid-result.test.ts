import { describe, expect, it } from "vitest";

import { driverLastName } from "@/lib/driver-name";
import { positionResultLabel } from "@/lib/grid-result";
import type { ScoreBreakdownLine, ScoreOutcome } from "@/lib/scoring";
import type {
  WeekendOfficialResultEntry,
  WeekendOfficialResultView,
} from "@/lib/weekend-types";

function line(
  driverExternalId: string,
  outcome: ScoreOutcome,
  extra: Partial<ScoreBreakdownLine> = {},
): ScoreBreakdownLine {
  return {
    bet: "p3",
    driverExternalId,
    odd: "2.00",
    basePoints: 25,
    percentage: null,
    points: 0,
    outcome,
    ...extra,
  };
}

function row(
  externalId: string,
  position: number | null,
  category: WeekendOfficialResultEntry["category"],
): WeekendOfficialResultEntry {
  return {
    position,
    category,
    lapsCompleted: null,
    driver: {
      id: externalId,
      externalId,
      code: externalId,
      number: null,
      fullName: externalId,
      teamName: "",
      teamColorHex: "#fff",
      headshotUrl: null,
      isActive: true,
    },
  };
}

const RESULT: WeekendOfficialResultView = {
  podium: [],
  poleDriver: null,
  fastestLapDriver: null,
  nonFinishers: [],
  classification: [
    row("norris", 2, "FINISHER"),
    row("stroll", 18, "DNF"),
    row("alonso", null, "DNS"),
  ],
};

describe("positionResultLabel", () => {
  it("tells where the driver finished", () => {
    expect(
      positionResultLabel(line("norris", "OTHER_PODIUM_POSITION"), RESULT),
    ).toBe("arrivé P2");
    expect(positionResultLabel(line("norris", "EXACT_POSITION"), RESULT)).toBe(
      "place exacte",
    );
  });

  it("names a retirement even when the driver has an official position", () => {
    expect(positionResultLabel(line("stroll", "MISS"), RESULT)).toBe("abandon");
    expect(positionResultLabel(line("alonso", "MISS"), RESULT)).toBe(
      "non partant",
    );
    expect(
      positionResultLabel(
        line("stroll", "MISS", { shieldApplied: true }),
        RESULT,
      ),
    ).toBe("abandon, bouclier");
  });

  it("handles missing data", () => {
    expect(positionResultLabel(undefined, RESULT)).toBe("");
    expect(positionResultLabel(line("x", "PENDING_RESULT"), null)).toBe(
      "en attente",
    );
    expect(positionResultLabel(line("x", "MISS"), null)).toBe("manqué");
  });
});

describe("driverLastName", () => {
  it.each([
    ["Max Verstappen", "Verstappen"],
    ["Andrea Kimi Antonelli", "Antonelli"],
    ["Nyck de Vries", "de Vries"],
    ["Giedo van der Garde", "van der Garde"],
    ["Zhou", "Zhou"],
  ])("%s", (fullName, expected) => {
    expect(driverLastName(fullName)).toBe(expected);
  });
});
