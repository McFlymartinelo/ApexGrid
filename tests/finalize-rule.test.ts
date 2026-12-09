import { describe, expect, it } from "vitest";

import {
  FINAL_DELAY_MS,
  shouldFinalize,
} from "@/lib/results/finalize-rule";

const HOUR = 60 * 60 * 1000;
const now = new Date("2026-07-28T12:00:00Z");

describe("shouldFinalize (§2.5)", () => {
  it("waits 24 h after the end of the session", () => {
    expect(
      shouldFinalize({
        endsAtUtc: new Date(now.getTime() - 23 * HOUR),
        stableSince: new Date(now.getTime() - 30 * HOUR),
        now,
      }),
    ).toBe(false);
  });

  it("waits 24 h of hash stability even for an old session", () => {
    expect(
      shouldFinalize({
        endsAtUtc: new Date(now.getTime() - 48 * HOUR),
        stableSince: new Date(now.getTime() - 23 * HOUR),
        now,
      }),
    ).toBe(false);
  });

  it("finalizes when both delays are satisfied", () => {
    expect(
      shouldFinalize({
        endsAtUtc: new Date(now.getTime() - 48 * HOUR),
        stableSince: new Date(now.getTime() - 25 * HOUR),
        now,
      }),
    ).toBe(true);
  });

  it("accepts the exact 24 h boundary", () => {
    expect(
      shouldFinalize({
        endsAtUtc: new Date(now.getTime() - FINAL_DELAY_MS),
        stableSince: new Date(now.getTime() - FINAL_DELAY_MS),
        now,
      }),
    ).toBe(true);
  });
});
