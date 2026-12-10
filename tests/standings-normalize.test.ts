import { describe, expect, it } from "vitest";

import {
  normalizeConstructorStandings,
  normalizeDriverStandingsRows,
} from "@/lib/jolpica/normalize";
import type {
  ConstructorStandingJson,
  DriverStandingJson,
} from "@/lib/jolpica/schemas";

describe("normalizeDriverStandingsRows", () => {
  it("keeps rank, points, wins and resolves legacy driver ids", () => {
    const standings: DriverStandingJson[] = [
      {
        position: "1",
        points: "575",
        wins: "19",
        Driver: {
          driverId: "verstappen",
          givenName: "Max",
          familyName: "Verstappen",
          code: "VER",
        },
        Constructors: [{ constructorId: "red_bull", name: "Red Bull" }],
      },
      {
        position: "2",
        points: "285.5",
        wins: "3",
        Driver: {
          driverId: "piastri",
          givenName: "Oscar",
          familyName: "Piastri",
          code: "PIA",
        },
        Constructors: [{ constructorId: "mclaren", name: "McLaren" }],
      },
    ];

    const rows = normalizeDriverStandingsRows(standings);
    expect(rows).toEqual([
      {
        driverExternalId: "max_verstappen",
        position: 1,
        points: "575.00",
        wins: 19,
        constructorId: "red_bull",
        constructorName: "Red Bull",
      },
      {
        driverExternalId: "piastri",
        position: 2,
        points: "285.50",
        wins: 3,
        constructorId: "mclaren",
        constructorName: "McLaren",
      },
    ]);
  });
});

describe("normalizeConstructorStandings", () => {
  it("maps constructor names to the frozen team colours", () => {
    const standings: ConstructorStandingJson[] = [
      {
        position: "1",
        points: "800",
        wins: "20",
        Constructor: { constructorId: "mclaren", name: "McLaren" },
      },
      {
        position: "2",
        points: "750",
        wins: "8",
        Constructor: { constructorId: "ferrari", name: "Ferrari" },
      },
    ];

    expect(normalizeConstructorStandings(standings)).toEqual([
      {
        constructorId: "mclaren",
        teamName: "McLaren",
        teamColorHex: "#FF8000",
        position: 1,
        points: "800.00",
        wins: 20,
      },
      {
        constructorId: "ferrari",
        teamName: "Ferrari",
        teamColorHex: "#E8002D",
        position: 2,
        points: "750.00",
        wins: 8,
      },
    ]);
  });
});
