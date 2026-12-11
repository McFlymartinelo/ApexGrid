import { afterEach, describe, expect, it, vi } from "vitest";

import { getSeasonSummary } from "@/lib/season-summary";

function jsonResponse(payload: unknown) {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => payload,
  };
}

describe("getSeasonSummary", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps the champion and drops non-classified drivers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("driverStandings")) {
          return jsonResponse({
            MRData: {
              StandingsTable: {
                StandingsLists: [
                  {
                    season: "2017",
                    round: "20",
                    DriverStandings: [
                      {
                        position: "1",
                        points: "363",
                        wins: "9",
                        Driver: {
                          driverId: "hamilton",
                          code: "HAM",
                          givenName: "Lewis",
                          familyName: "Hamilton",
                          nationality: "British",
                        },
                        Constructors: [
                          { constructorId: "mercedes", name: "Mercedes" },
                        ],
                      },
                      {
                        positionText: "-",
                        points: "0",
                        wins: "0",
                        Driver: {
                          driverId: "button",
                          code: "BUT",
                          givenName: "Jenson",
                          familyName: "Button",
                          nationality: "British",
                        },
                        Constructors: [
                          { constructorId: "mclaren", name: "McLaren" },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          });
        }
        return jsonResponse({
          MRData: {
            StandingsTable: {
              StandingsLists: [
                {
                  season: "2017",
                  round: "20",
                  ConstructorStandings: [
                    {
                      position: "1",
                      points: "668",
                      wins: "12",
                      Constructor: {
                        constructorId: "mercedes",
                        name: "Mercedes",
                      },
                    },
                  ],
                },
              ],
            },
          },
        });
      }),
    );

    const summary = await getSeasonSummary(2017);

    expect(summary?.round).toBe(20);
    expect(summary?.drivers).toHaveLength(1);
    expect(summary?.drivers[0]).toMatchObject({
      position: 1,
      fullName: "Lewis Hamilton",
      code: "HAM",
      teamName: "Mercedes",
      points: "363.00",
      wins: 9,
    });
    expect(summary?.constructors[0]).toMatchObject({
      position: 1,
      teamName: "Mercedes",
      points: "668.00",
      wins: 12,
    });
  });

  it("returns null when the season has no standings", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          MRData: { StandingsTable: { StandingsLists: [] } },
        }),
      ),
    );

    await expect(getSeasonSummary(2028)).resolves.toBeNull();
  });

  it("skips non-classified constructors of early seasons", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("driverStandings")) {
          return jsonResponse({
            MRData: { StandingsTable: { StandingsLists: [] } },
          });
        }
        return jsonResponse({
          MRData: {
            StandingsTable: {
              StandingsLists: [
                {
                  season: "1958",
                  round: "11",
                  ConstructorStandings: [
                    {
                      position: "1",
                      points: "48",
                      wins: "6",
                      Constructor: {
                        constructorId: "vanwall",
                        name: "Vanwall",
                      },
                    },
                    {
                      positionText: "-",
                      points: "0",
                      wins: "0",
                      Constructor: {
                        constructorId: "porsche",
                        name: "Porsche",
                      },
                    },
                  ],
                },
              ],
            },
          },
        });
      }),
    );

    const summary = await getSeasonSummary(1958);

    expect(summary?.constructors).toHaveLength(1);
    expect(summary?.constructors[0]).toMatchObject({
      position: 1,
      teamName: "Vanwall",
      points: "48.00",
    });
  });

  it("rejects an out-of-range season without calling Jolpica", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    await expect(getSeasonSummary(1800)).rejects.toThrow("INVALID_SEASON");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
