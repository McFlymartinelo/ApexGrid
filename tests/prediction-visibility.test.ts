import { describe, expect, it } from "vitest";

import { EMPTY_PICKS, type DraftPicks } from "@/lib/grid-picks";
import {
  getPredictionVisibility,
  toVisibleJokers,
  toVisiblePrediction,
} from "@/lib/prediction-visibility";

const PICKS: DraftPicks = {
  ...EMPTY_PICKS,
  p1: "LEC",
  p2: "VER",
  p3: "NOR",
  pole: "LEC",
  fastest_lap: "NOR",
  dnf: "STR",
};

const REVEAL = new Date("2026-06-07T12:55:00.000Z");
const BEFORE_REVEAL = new Date(REVEAL.getTime() - 1);
const AT_REVEAL = new Date(REVEAL.getTime());
const AFTER_REVEAL = new Date(REVEAL.getTime() + 1);

function visibility(options?: {
  viewerId?: string | null;
  member?: boolean;
  revealAtUtc?: Date;
  now?: Date;
}) {
  return getPredictionVisibility({
    viewerId: options?.viewerId === undefined ? "me" : options.viewerId,
    ownerId: "me",
    viewerIsLeagueMember: options?.member ?? true,
    revealAtUtc: options?.revealAtUtc ?? REVEAL,
    now: options?.now ?? BEFORE_REVEAL,
  });
}

describe("getPredictionVisibility (§1.3)", () => {
  it("always reveals the owner's own grid", () => {
    expect(visibility({ now: BEFORE_REVEAL })).toBe("OWNER");
    expect(visibility({ now: AFTER_REVEAL })).toBe("OWNER");
  });

  it("masks a league member strictly before reveal_at_utc", () => {
    expect(visibility({ viewerId: "friend", now: BEFORE_REVEAL })).toBe(
      "MASKED",
    );
  });

  it("reveals a league member exactly at reveal_at_utc", () => {
    expect(visibility({ viewerId: "friend", now: AT_REVEAL })).toBe("REVEALED");
    expect(visibility({ viewerId: "friend", now: AFTER_REVEAL })).toBe(
      "REVEALED",
    );
  });

  it("keeps the race masked after the lock but before start − 5 min", () => {
    const lockedAt = new Date("2026-06-06T14:00:00.000Z");
    expect(
      visibility({
        viewerId: "friend",
        now: new Date(lockedAt.getTime() + 60_000),
      }),
    ).toBe("MASKED");
  });

  it("never reveals a non-member, even after the reveal", () => {
    expect(
      visibility({ viewerId: "stranger", member: false, now: AFTER_REVEAL }),
    ).toBe("MASKED");
    expect(visibility({ viewerId: null, member: false, now: AT_REVEAL })).toBe(
      "MASKED",
    );
  });
});

describe("toVisiblePrediction (§1.3)", () => {
  it("marks an absent prediction as not submitted", () => {
    expect(toVisiblePrediction(null, "MASKED")).toEqual({
      submitted: false,
      picks: null,
    });
  });

  it("returns no picks at all when masked", () => {
    expect(toVisiblePrediction(PICKS, "MASKED")).toEqual({
      submitted: true,
      picks: null,
    });
    expect(JSON.stringify(toVisiblePrediction(PICKS, "MASKED"))).not.toContain(
      "LEC",
    );
  });

  it("returns the picks to the owner and to revealed members", () => {
    expect(toVisiblePrediction(PICKS, "OWNER")).toEqual({
      submitted: true,
      picks: PICKS,
    });
    expect(toVisiblePrediction(PICKS, "REVEALED")).toEqual({
      submitted: true,
      picks: PICKS,
    });
  });
});

describe("toVisibleJokers (§1.3)", () => {
  const JOKERS = ["DRS_DOUBLE", "SUPER_SOFT_DNF_SHIELD"] as const;

  it("never serialises a joker before reveal_at_utc", () => {
    expect(toVisibleJokers(JOKERS, "MASKED")).toBeNull();
    expect(JSON.stringify(toVisibleJokers(JOKERS, "MASKED"))).not.toContain(
      "DRS",
    );
  });

  it("serialises jokers to the owner and after the reveal", () => {
    expect(toVisibleJokers(JOKERS, "OWNER")).toEqual([...JOKERS]);
    expect(toVisibleJokers(JOKERS, "REVEALED")).toEqual([...JOKERS]);
  });

  it("returns an empty list when the member used no joker", () => {
    expect(toVisibleJokers([], "REVEALED")).toEqual([]);
    expect(toVisibleJokers([], "MASKED")).toBeNull();
  });
});
