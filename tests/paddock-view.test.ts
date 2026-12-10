import { describe, expect, it } from "vitest";

import {
  buildPaddockDistribution,
  canRevealPaddock,
  parseGridPenalties,
  parseLast3Winners,
} from "@/lib/paddock-view";

const externalById = new Map([
  ["db-lec", "LEC"],
  ["db-ver", "VER"],
]);

describe("buildPaddockDistribution", () => {
  it("counts answers globally and sorts them", () => {
    const distribution = buildPaddockDistribution(
      [
        { duelDriverId: "db-lec", safetyCarDeployed: true, dnfBucket: "2_3" },
        { duelDriverId: "db-lec", safetyCarDeployed: true, dnfBucket: "4_PLUS" },
        { duelDriverId: "db-ver", safetyCarDeployed: false, dnfBucket: null },
        { duelDriverId: null, safetyCarDeployed: null, dnfBucket: null },
      ],
      externalById,
    );

    expect(distribution.answered).toBe(3);
    expect(distribution.duel).toEqual([
      { driverExternalId: "LEC", count: 2 },
      { driverExternalId: "VER", count: 1 },
    ]);
    expect(distribution.safetyCar).toEqual([
      { deployed: true, count: 2 },
      { deployed: false, count: 1 },
    ]);
    expect(distribution.dnfBucket).toEqual([
      { bucket: "2_3", count: 1 },
      { bucket: "4_PLUS", count: 1 },
    ]);
  });
});

describe("canRevealPaddock", () => {
  const revealAtUtc = new Date("2026-03-08T13:55:00Z");

  it("masks other answers until reveal_at_utc", () => {
    expect(
      canRevealPaddock(
        { revealAtUtc },
        new Date("2026-03-08T13:54:59Z"),
      ),
    ).toBe(false);
    expect(
      canRevealPaddock({ revealAtUtc }, new Date("2026-03-08T13:55:00Z")),
    ).toBe(true);
  });
});

describe("stored insight parsing", () => {
  it("returns empty lists for missing or malformed json", () => {
    expect(parseLast3Winners(null)).toEqual([]);
    expect(parseLast3Winners([{ year: "2025" }])).toEqual([]);
    expect(parseGridPenalties([{ driverExternalId: "LEC" }])).toEqual([]);
  });

  it("keeps valid stored winners and penalties", () => {
    expect(
      parseLast3Winners([
        {
          year: 2025,
          round: 16,
          raceName: "Grand Prix d'Italie",
          driverName: "Max Verstappen",
          teamName: "Red Bull Racing",
        },
      ]),
    ).toHaveLength(1);
    expect(
      parseGridPenalties([
        { driverExternalId: "LEC", label: "+5 places" },
      ]),
    ).toEqual([{ driverExternalId: "LEC", label: "+5 places" }]);
  });
});
