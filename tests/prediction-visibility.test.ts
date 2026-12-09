import { describe, expect, it } from "vitest";

import { EMPTY_PICKS, type DraftPicks } from "@/lib/grid-picks";
import {
  getPredictionVisibility,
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

function visibility(options?: {
  viewerId?: string | null;
  member?: boolean;
  status?: "OPEN" | "LOCKED" | "PROVISIONAL" | "FINAL";
}) {
  return getPredictionVisibility({
    viewerId: options?.viewerId === undefined ? "me" : options.viewerId,
    ownerId: "me",
    viewerIsLeagueMember: options?.member ?? true,
    effectiveStatus: options?.status ?? "OPEN",
  });
}

describe("getPredictionVisibility (§4)", () => {
  it("always reveals the owner's own grid", () => {
    expect(visibility({ status: "OPEN" })).toBe("OWNER");
    expect(visibility({ status: "FINAL" })).toBe("OWNER");
  });

  it("masks a league member while the session is OPEN", () => {
    expect(visibility({ viewerId: "friend", status: "OPEN" })).toBe("MASKED");
  });

  it("reveals a league member once the session leaves OPEN", () => {
    for (const status of ["LOCKED", "PROVISIONAL", "FINAL"] as const) {
      expect(visibility({ viewerId: "friend", status })).toBe("REVEALED");
    }
  });

  it("never reveals a non-member, even after the lock", () => {
    expect(
      visibility({ viewerId: "stranger", member: false, status: "FINAL" }),
    ).toBe("MASKED");
    expect(
      visibility({ viewerId: null, member: false, status: "LOCKED" }),
    ).toBe("MASKED");
  });
});

describe("toVisiblePrediction (§4)", () => {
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
