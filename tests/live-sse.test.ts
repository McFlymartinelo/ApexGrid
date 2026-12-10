import { describe, expect, it } from "vitest";

import {
  formatSseEvent,
  liveStreamAccess,
  parseLastEventId,
  parseLiveNotify,
} from "@/lib/live/sse";

describe("liveStreamAccess", () => {
  const revealAtUtc = new Date("2026-03-08T13:55:00Z");
  const now = new Date("2026-03-08T14:00:00Z");

  it("accepts a league member after reveal on a race", () => {
    expect(
      liveStreamAccess({
        isMember: true,
        sessionType: "RACE",
        revealAtUtc,
        now,
      }),
    ).toEqual({ allowed: true });
  });

  it("refuses a non-member, a pre-reveal stream and a non-race session", () => {
    expect(
      liveStreamAccess({
        isMember: false,
        sessionType: "RACE",
        revealAtUtc,
        now,
      }),
    ).toMatchObject({ allowed: false, reason: "NOT_MEMBER" });

    expect(
      liveStreamAccess({
        isMember: true,
        sessionType: "RACE",
        revealAtUtc,
        now: new Date(revealAtUtc.getTime() - 1),
      }),
    ).toMatchObject({ allowed: false, reason: "NOT_REVEALED" });

    expect(
      liveStreamAccess({
        isMember: true,
        sessionType: "QUALIFYING",
        revealAtUtc,
        now,
      }),
    ).toMatchObject({ allowed: false, reason: "NOT_LIVE_SESSION" });
  });
});

describe("Live stream wire format", () => {
  it("parses the tiny worker NOTIFY payload", () => {
    expect(
      parseLiveNotify(
        JSON.stringify({
          sessionId: "2c364ad4-a5d1-42e3-8254-fb1b88541390",
          version: 1234,
        }),
      ),
    ).toEqual({
      sessionId: "2c364ad4-a5d1-42e3-8254-fb1b88541390",
      version: 1234,
    });
    expect(parseLiveNotify("not json")).toBeNull();
    expect(parseLiveNotify(JSON.stringify({ version: 1 }))).toBeNull();
  });

  it("parses Last-Event-ID defensively", () => {
    expect(parseLastEventId("42")).toBe(42);
    expect(parseLastEventId("0")).toBe(0);
    expect(parseLastEventId(null)).toBeNull();
    expect(parseLastEventId("-1")).toBeNull();
    expect(parseLastEventId("abc")).toBeNull();
  });

  it("formats id, event and a one-line JSON data field", () => {
    expect(
      formatSseEvent({ id: 7, event: "snapshot", data: { a: 1 } }),
    ).toBe('id: 7\nevent: snapshot\ndata: {"a":1}\n\n');
    expect(formatSseEvent({ data: { a: 1 } })).toBe('data: {"a":1}\n\n');
  });
});
