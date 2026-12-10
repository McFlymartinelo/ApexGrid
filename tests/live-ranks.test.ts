import { describe, expect, it } from "vitest";

import { computeLiveLeagueRanks } from "@/lib/live/ranks";

describe("computeLiveLeagueRanks", () => {
  it("ranks by official + live points and exposes previous ranks", () => {
    const ranks = computeLiveLeagueRanks({
      members: [
        { userId: "a", displayName: "Alice", officialPoints: 10, livePoints: 0 },
        { userId: "b", displayName: "Bob", officialPoints: 8, livePoints: 5 },
        { userId: "c", displayName: "Chloé", officialPoints: 9, livePoints: 0 },
      ],
      previousRanks: new Map([
        ["a", 1],
        ["b", 2],
        ["c", 3],
      ]),
    });

    expect(ranks).toEqual([
      { userId: "b", totalPoints: 13, rank: 1, prevRank: 2 },
      { userId: "a", totalPoints: 10, rank: 2, prevRank: 1 },
      { userId: "c", totalPoints: 9, rank: 3, prevRank: 3 },
    ]);
  });

  it("breaks equal totals alphabetically and leaves unknown prevRank null", () => {
    const ranks = computeLiveLeagueRanks({
      members: [
        { userId: "b", displayName: "Bravo", officialPoints: 5, livePoints: 1 },
        { userId: "a", displayName: "Alpha", officialPoints: 5, livePoints: 1 },
      ],
      previousRanks: new Map(),
    });

    expect(ranks.map((row) => row.userId)).toEqual(["a", "b"]);
    expect(ranks.every((row) => row.prevRank === null)).toBe(true);
  });
});
