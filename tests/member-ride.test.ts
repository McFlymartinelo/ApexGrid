import { describe, expect, it } from "vitest";

import { memberRide } from "@/lib/member-ride";
import type { WeekendDriver } from "@/lib/weekend-types";

function driver(
  externalId: string,
  fullName: string,
  number: number,
  teamName: string,
  teamColorHex: string,
): WeekendDriver {
  return {
    id: externalId,
    externalId,
    code: externalId.slice(0, 3).toUpperCase(),
    number,
    fullName,
    teamName,
    teamColorHex,
    headshotUrl: null,
    isActive: true,
  };
}

const DRIVERS = [
  driver("antonelli", "Andrea Kimi Antonelli", 12, "Mercedes", "#27F4D2"),
  driver("leclerc", "Charles Leclerc", 16, "Ferrari", "#E8002D"),
];

const ride = (favoriteDriver: string | null, favoriteTeam: string | null) =>
  memberRide({ favoriteDriver, favoriteTeam }, DRIVERS, 2026);

describe("memberRide", () => {
  it("puts the favourite driver and number in another team's car", () => {
    expect(ride("antonelli", "Ferrari")).toMatchObject({
      teamName: "Ferrari",
      color: "#E8002D",
      car: "FER",
      driver: { name: "Antonelli", number: 12, color: "#27F4D2" },
    });
  });

  it("uses the driver's own team without a favourite team", () => {
    expect(ride("antonelli", null)).toMatchObject({
      car: "MER",
      driver: { number: 12 },
    });
  });

  it("keeps the car without a driver", () => {
    expect(ride(null, "Ferrari")).toMatchObject({ car: "FER", driver: null });
  });

  it("is null without favourites, or when they left the season", () => {
    expect(ride(null, null)).toBeNull();
    expect(ride("senna", "Lotus")).toBeNull();
  });

  it("has no 3D car for a season without models", () => {
    expect(
      memberRide(
        { favoriteDriver: null, favoriteTeam: "Ferrari" },
        DRIVERS,
        2027,
      ),
    ).toMatchObject({ teamName: "Ferrari", car: null });
  });
});
