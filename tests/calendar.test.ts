import { describe, expect, it } from "vitest";

import {
  aggregateSessionStatus,
  calendarSection,
} from "@/lib/calendar";

const HOUR = 60 * 60 * 1000;
const now = new Date("2026-07-26T12:00:00Z");

describe("calendarSection", () => {
  it("classifies a weekend before its first session as upcoming", () => {
    expect(
      calendarSection(
        new Date(now.getTime() + HOUR),
        new Date(now.getTime() + 3 * HOUR),
        now,
      ),
    ).toBe("UPCOMING");
  });

  it("classifies a weekend between its first and last session as current", () => {
    expect(
      calendarSection(
        new Date(now.getTime() - HOUR),
        new Date(now.getTime() + HOUR),
        now,
      ),
    ).toBe("CURRENT");
  });

  it("classifies a weekend after its last session as past", () => {
    expect(
      calendarSection(
        new Date(now.getTime() - 3 * HOUR),
        new Date(now.getTime() - HOUR),
        now,
      ),
    ).toBe("PAST");
  });

  it("treats the exact boundaries as current", () => {
    expect(calendarSection(now, new Date(now.getTime() + HOUR), now)).toBe(
      "CURRENT",
    );
    expect(calendarSection(new Date(now.getTime() - HOUR), now, now)).toBe(
      "CURRENT",
    );
  });
});

describe("aggregateSessionStatus", () => {
  it("keeps FINAL only when every session is final", () => {
    expect(aggregateSessionStatus(["FINAL", "FINAL"])).toBe("FINAL");
    expect(aggregateSessionStatus(["FINAL", "LOCKED"])).toBe("LOCKED");
  });

  it("promotes LIVE before PROVISIONAL", () => {
    expect(aggregateSessionStatus(["FINAL", "LIVE"])).toBe("LIVE");
    expect(aggregateSessionStatus(["LIVE", "PROVISIONAL"])).toBe("LIVE");
  });

  it("promotes provisional as soon as one session is provisional", () => {
    expect(aggregateSessionStatus(["FINAL", "PROVISIONAL"])).toBe(
      "PROVISIONAL",
    );
    expect(aggregateSessionStatus(["OPEN", "PROVISIONAL"])).toBe(
      "PROVISIONAL",
    );
  });

  it("shows OPEN while at least one session can still be played", () => {
    expect(aggregateSessionStatus(["OPEN", "LOCKED"])).toBe("OPEN");
  });

  it("falls back to LOCKED for an empty weekend", () => {
    expect(aggregateSessionStatus([])).toBe("LOCKED");
    expect(aggregateSessionStatus(["LOCKED", "LOCKED"])).toBe("LOCKED");
  });
});
