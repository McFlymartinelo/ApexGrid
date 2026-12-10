import { describe, expect, it } from "vitest";
import type { z } from "zod";

import {
  pickClosestRaceSession,
  resolveHistoricalSafetyCar,
  type OpenF1RaceSession,
} from "@/lib/openf1/history";
import type { OpenF1Client } from "@/lib/openf1/client";

function session(
  overrides: Partial<OpenF1RaceSession> & { session_key: number },
): OpenF1RaceSession {
  return {
    session_name: "Race",
    session_type: "Race",
    date_start: "2025-07-06T14:00:00+00:00",
    date_end: "2025-07-06T16:00:00+00:00",
    circuit_short_name: "Silverstone",
    location: "Silverstone",
    meeting_key: 1,
    year: 2025,
    ...overrides,
  };
}

function fakeClient(routes: {
  sessions?: OpenF1RaceSession[];
  raceControl?: unknown[];
  fail?: Error;
}): OpenF1Client {
  return {
    async fetchJson<T>(path: string, _schema: z.ZodType<T>): Promise<T> {
      if (routes.fail) throw routes.fail;
      if (path.startsWith("/sessions")) {
        return (routes.sessions ?? []) as T;
      }
      if (path.startsWith("/race_control")) {
        return (routes.raceControl ?? []) as T;
      }
      throw new Error(`Unexpected path ${path}`);
    },
  };
}

describe("pickClosestRaceSession", () => {
  it("ignores non-race sessions and picks the closest race", () => {
    const target = new Date("2025-07-06T14:00:00Z");
    const chosen = pickClosestRaceSession(
      [
        session({
          session_key: 1,
          session_name: "Qualifying",
          session_type: "Qualifying",
          date_start: "2025-07-06T13:00:00+00:00",
        }),
        session({
          session_key: 2,
          date_start: "2025-07-06T14:02:00+00:00",
        }),
        session({
          session_key: 3,
          date_start: "2025-06-29T14:00:00+00:00",
        }),
      ],
      target,
    );

    expect(chosen?.session_key).toBe(2);
  });

  it("returns null when no race is within the tolerance", () => {
    expect(
      pickClosestRaceSession(
        [session({ session_key: 1, date_start: "2025-07-20T14:00:00+00:00" })],
        new Date("2025-07-06T14:00:00Z"),
      ),
    ).toBeNull();
  });
});

describe("resolveHistoricalSafetyCar", () => {
  const target = new Date("2025-07-06T14:00:00Z");

  it("detects a real Safety Car and ignores a VSC", async () => {
    const real = await resolveHistoricalSafetyCar(
      { year: 2025, startsAtUtc: target },
      fakeClient({
        sessions: [session({ session_key: 42 })],
        raceControl: [
          { category: "SafetyCar", message: "SAFETY CAR DEPLOYED" },
          { category: "SafetyCar", message: "SAFETY CAR IN THIS LAP" },
        ],
      }),
    );
    expect(real).toEqual({
      status: "RESOLVED",
      safetyCarDeployed: true,
      sessionKey: 42,
      messageCount: 2,
    });

    const virtual = await resolveHistoricalSafetyCar(
      { year: 2025, startsAtUtc: target },
      fakeClient({
        sessions: [session({ session_key: 42 })],
        raceControl: [
          { category: "SafetyCar", message: "VIRTUAL SAFETY CAR DEPLOYED" },
          { category: "SafetyCar", message: "VSC ENDING" },
        ],
      }),
    );
    expect(virtual).toMatchObject({
      status: "RESOLVED",
      safetyCarDeployed: false,
    });
  });

  it("reports an unavailable race when no session matches", async () => {
    expect(
      await resolveHistoricalSafetyCar(
        { year: 2025, startsAtUtc: target },
        fakeClient({ sessions: [] }),
      ),
    ).toEqual({ status: "UNAVAILABLE", reason: "NO_SESSION" });
  });

  it("never throws when the feed fails", async () => {
    const result = await resolveHistoricalSafetyCar(
      { year: 2025, startsAtUtc: target },
      fakeClient({ fail: new Error("network down") }),
    );
    expect(result).toEqual({
      status: "UNAVAILABLE",
      reason: "FETCH_FAILED",
      message: "network down",
    });
  });
});
