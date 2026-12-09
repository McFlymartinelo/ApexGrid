import { describe, expect, it } from "vitest";

import { rankMembers, type RankableMember } from "@/lib/league-ranking";

function member(
  overrides: Partial<RankableMember> & { displayName: string },
): RankableMember {
  return {
    userId: `user-${overrides.displayName}`,
    totalPoints: 0,
    lastFinalPoints: 0,
    provisional: false,
    isMe: false,
    isOwner: false,
    avatarSeed: overrides.displayName.slice(0, 2).toUpperCase(),
    ...overrides,
  };
}

describe("rankMembers (§4)", () => {
  it("sorts by total points first", () => {
    const ranking = rankMembers([
      member({ displayName: "Alice", totalPoints: 10 }),
      member({ displayName: "Bob", totalPoints: 30 }),
      member({ displayName: "Chloé", totalPoints: 20 }),
    ]);
    expect(ranking.map((entry) => entry.displayName)).toEqual([
      "Bob",
      "Chloé",
      "Alice",
    ]);
  });

  it("uses the last FINAL session as tie-break", () => {
    const ranking = rankMembers([
      member({ displayName: "Alice", totalPoints: 118, lastFinalPoints: 52 }),
      member({ displayName: "Bob", totalPoints: 118, lastFinalPoints: 64 }),
      member({ displayName: "Chloé", totalPoints: 118, lastFinalPoints: 58 }),
    ]);
    expect(ranking.map((entry) => entry.displayName)).toEqual([
      "Bob",
      "Chloé",
      "Alice",
    ]);
  });

  it("falls back to French alphabetical order", () => {
    const ranking = rankMembers([
      member({ displayName: "Zoé", totalPoints: 50, lastFinalPoints: 10 }),
      member({ displayName: "Élodie", totalPoints: 50, lastFinalPoints: 10 }),
      member({ displayName: "Alice", totalPoints: 50, lastFinalPoints: 10 }),
    ]);
    expect(ranking.map((entry) => entry.displayName)).toEqual([
      "Alice",
      "Élodie",
      "Zoé",
    ]);
  });

  it("is deterministic for identical names and does not mutate input", () => {
    const input = [
      member({ displayName: "Alex", userId: "user-z", totalPoints: 5 }),
      member({ displayName: "Alex", userId: "user-a", totalPoints: 5 }),
    ];
    const snapshot = input.map((entry) => entry.userId);

    const ranking = rankMembers(input);

    expect(ranking.map((entry) => entry.userId)).toEqual([
      "user-a",
      "user-z",
    ]);
    expect(input.map((entry) => entry.userId)).toEqual(snapshot);
  });

  it("keeps a provisional flag without changing the order", () => {
    const ranking = rankMembers([
      member({ displayName: "Alice", totalPoints: 10, provisional: true }),
      member({ displayName: "Bob", totalPoints: 20 }),
    ]);
    expect(ranking[0]?.displayName).toBe("Bob");
    expect(ranking[1]?.provisional).toBe(true);
  });
});
