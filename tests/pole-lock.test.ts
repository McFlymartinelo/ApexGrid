import { describe, expect, it } from "vitest";

import type { SessionType } from "@/lib/domain";
import { isPoleLocked, poleLockAt } from "@/lib/pole-lock";

const qualifying = new Date("2026-07-18T14:00:00Z");
const extraSessionsJson = [
  {
    type: "SPRINT_QUALIFYING",
    startsAtUtc: "2026-07-17T14:30:00.000Z",
    endsAtUtc: "2026-07-17T15:30:00.000Z",
  },
];

describe("poleLockAt", () => {
  const lockOf = (type: SessionType) =>
    poleLockAt({
      type,
      sessions: [{ type: "QUALIFYING", startsAtUtc: qualifying }],
      extraSessionsJson,
    });

  it("freezes the pole when the session deciding it starts", () => {
    expect(lockOf("RACE")).toEqual(qualifying);
    expect(lockOf("SPRINT")).toEqual(new Date("2026-07-17T14:30:00Z"));
    expect(lockOf("QUALIFYING")).toBeNull();
    expect(lockOf("SPRINT_QUALIFYING")).toBeNull();
  });

  it("follows the sprint qualifying session first", () => {
    const startsAtUtc = new Date("2026-07-17T14:45:00Z");
    expect(
      poleLockAt({
        type: "SPRINT",
        sessions: [{ type: "SPRINT_QUALIFYING", startsAtUtc }],
        extraSessionsJson,
      }),
    ).toEqual(startsAtUtc);
  });

  it("locks exactly at that instant, never without a known time", () => {
    expect(isPoleLocked(qualifying, new Date(qualifying.getTime() - 1))).toBe(
      false,
    );
    expect(isPoleLocked(qualifying, qualifying)).toBe(true);
    expect(isPoleLocked(null, qualifying)).toBe(false);
  });
});
