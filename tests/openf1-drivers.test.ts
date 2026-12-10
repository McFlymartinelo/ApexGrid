import { describe, expect, it } from "vitest";
import type { z } from "zod";

import type { OpenF1Client } from "@/lib/openf1/client";
import {
  fetchDriverHeadshots,
  OPENF1_FIRST_SEASON,
} from "@/lib/openf1/drivers";

type SessionFixture = {
  session_key: number;
  session_name: string;
  date_start: string;
};
type DriverFixture = {
  driver_number: number;
  name_acronym: string;
  headshot_url: string | null;
};

function fakeClient(routes: {
  sessions?: SessionFixture[];
  driversBySession?: Record<number, DriverFixture[]>;
  calls?: string[];
}): OpenF1Client {
  return {
    async fetchJson<T>(path: string, _schema: z.ZodType<T>): Promise<T> {
      routes.calls?.push(path);
      if (path.startsWith("sessions")) {
        return (routes.sessions ?? []) as T;
      }
      const match = /^drivers\?session_key=(\d+)$/.exec(path);
      if (match) {
        return (routes.driversBySession?.[Number(match[1])] ?? []) as T;
      }
      throw new Error(`Unexpected path ${path}`);
    },
  };
}

function session(
  session_key: number,
  session_name: string,
  date_start: string,
): SessionFixture {
  return { session_key, session_name, date_start };
}

describe("fetchDriverHeadshots", () => {
  it("merges the season opener and finale so mid-season moves are covered", async () => {
    const calls: string[] = [];
    const headshots = await fetchDriverHeadshots(
      2026,
      fakeClient({
        calls,
        sessions: [
          session(1, "Practice 1", "2026-03-06T01:30:00+00:00"),
          session(2, "Qualifying", "2026-03-07T05:00:00+00:00"),
          session(3, "Race", "2026-03-08T04:00:00+00:00"),
          session(10, "Race", "2026-12-06T13:00:00+00:00"),
        ],
        driversBySession: {
          3: [
            {
              driver_number: 31,
              name_acronym: "OCO",
              headshot_url: "https://media.formula1.com/oco.png",
            },
          ],
          10: [
            {
              driver_number: 1,
              name_acronym: "NOR",
              headshot_url: "https://media.formula1.com/nor.png",
            },
            {
              driver_number: 51,
              name_acronym: " cam ",
              headshot_url: null,
            },
          ],
        },
      }),
    );

    expect(calls).toEqual([
      "sessions?year=2026",
      "drivers?session_key=3",
      "drivers?session_key=10",
    ]);
    expect([...headshots]).toEqual([
      ["OCO", "https://media.formula1.com/oco.png"],
      ["NOR", "https://media.formula1.com/nor.png"],
    ]);
  });

  it("falls back to the latest session when no race is flagged", async () => {
    const calls: string[] = [];
    const headshots = await fetchDriverHeadshots(
      2026,
      fakeClient({
        calls,
        sessions: [
          session(1, "Practice 1", "2026-03-06T01:30:00+00:00"),
          session(2, "Practice 2", "2026-03-06T05:00:00+00:00"),
        ],
        driversBySession: {
          2: [
            {
              driver_number: 1,
              name_acronym: "NOR",
              headshot_url: "https://media.formula1.com/nor.png",
            },
          ],
        },
      }),
    );

    expect(calls).toEqual([
      "sessions?year=2026",
      "drivers?session_key=2",
    ]);
    expect(headshots.get("NOR")).toBe("https://media.formula1.com/nor.png");
  });

  it("returns an empty map before OpenF1's first season without networking", async () => {
    const calls: string[] = [];
    const headshots = await fetchDriverHeadshots(
      OPENF1_FIRST_SEASON - 1,
      fakeClient({ calls }),
    );

    expect(headshots.size).toBe(0);
    expect(calls).toEqual([]);
  });

  it("returns an empty map when the season has no OpenF1 session", async () => {
    const calls: string[] = [];
    const headshots = await fetchDriverHeadshots(
      2026,
      fakeClient({ calls, sessions: [] }),
    );

    expect(headshots.size).toBe(0);
    expect(calls).toEqual(["sessions?year=2026"]);
  });
});
