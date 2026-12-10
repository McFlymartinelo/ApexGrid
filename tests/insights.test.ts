import { describe, expect, it } from "vitest";

import {
  computeSafetyCarRatePct,
  normalizeCircuitWinners,
} from "@/lib/insights";
import type { CircuitWinnerRaceJson } from "@/lib/jolpica/schemas";

function race(
  season: string,
  round: string,
  date: string,
  familyName = "Verstappen",
): CircuitWinnerRaceJson {
  return {
    season,
    round,
    raceName: "Italian Grand Prix",
    Circuit: {
      circuitId: "monza",
      circuitName: "Autodromo Nazionale di Monza",
      Location: { country: "Italy", locality: "Monza" },
    },
    date,
    time: "13:00:00Z",
    Results: [
      {
        position: "1",
        Driver: {
          driverId: "max_verstappen",
          givenName: "Max",
          familyName,
        },
        Constructor: { constructorId: "red_bull", name: "Red Bull" },
      },
    ],
  };
}

describe("normalizeCircuitWinners", () => {
  it("keeps the last three distinct seasons, most recent first", () => {
    const winners = normalizeCircuitWinners([
      race("2022", "16", "2022-09-11"),
      race("2023", "15", "2023-09-03"),
      race("2024", "16", "2024-09-01"),
      race("2024", "7", "2024-04-21"),
      race("2025", "16", "2025-09-07", "Norris"),
    ]);

    expect(winners.map((winner) => winner.year)).toEqual([2025, 2024, 2023]);
    expect(winners[0]).toMatchObject({
      driverName: "Max Norris",
      teamName: "Red Bull Racing",
      raceName: "Grand Prix d'Italie",
      round: 16,
    });
    expect(winners[1]?.round).toBe(16);
  });

  it("ignores entries without a winner or a start time", () => {
    const withoutResults = {
      ...race("2025", "16", "2025-09-07"),
      Results: [],
    };
    const withoutTime = {
      ...race("2024", "16", "2024-09-01"),
      time: undefined,
    };

    expect(
      normalizeCircuitWinners([withoutResults, withoutTime]),
    ).toEqual([]);
  });
});

describe("computeSafetyCarRatePct", () => {
  it("returns an integer percentage, or null without editions", () => {
    expect(computeSafetyCarRatePct([])).toBeNull();
    expect(computeSafetyCarRatePct([true, false])).toBe(50);
    expect(computeSafetyCarRatePct([true, true, false])).toBe(67);
    expect(computeSafetyCarRatePct([true, true, true])).toBe(100);
    expect(computeSafetyCarRatePct([false, false])).toBe(0);
  });
});
