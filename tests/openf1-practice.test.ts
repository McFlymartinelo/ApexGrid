import { describe, expect, it } from "vitest";

import {
  buildCompoundUsage,
  buildPracticeResult,
  pickPracticeSession,
} from "@/lib/openf1/practice";
import type { OpenF1RaceSession } from "@/lib/openf1/history";
import {
  formatGapSeconds,
  formatLapSeconds,
  mergeExtraSessions,
  parseExtraSessionsJson,
} from "@/lib/practice-types";

function session(
  overrides: Partial<OpenF1RaceSession> & { session_key: number },
): OpenF1RaceSession {
  return {
    session_name: "Practice 1",
    session_type: "Practice",
    date_start: "2026-03-06T01:30:00+00:00",
    date_end: "2026-03-06T02:30:00+00:00",
    circuit_short_name: "Melbourne",
    location: "Melbourne",
    meeting_key: 1279,
    year: 2026,
    ...overrides,
  };
}

describe("pickPracticeSession", () => {
  const target = new Date("2026-03-06T01:30:00Z");

  it("matches the practice name and closest start time", () => {
    const chosen = pickPracticeSession(
      [
        session({ session_key: 1, session_name: "Practice 2" }),
        session({ session_key: 2, date_start: "2026-03-06T01:31:00+00:00" }),
        session({ session_key: 3, date_start: "2026-03-07T01:30:00+00:00" }),
      ],
      "FP1",
      target,
    );
    expect(chosen?.session_key).toBe(2);
  });

  it("returns null when no session matches the type", () => {
    expect(
      pickPracticeSession(
        [session({ session_key: 1, session_name: "Practice 3" })],
        "FP1",
        target,
      ),
    ).toBeNull();
  });

  it("accepts both shootout aliases", () => {
    for (const name of ["Sprint Qualifying", "Sprint Shootout"]) {
      expect(
        pickPracticeSession(
          [session({ session_key: 9, session_name: name })],
          "SPRINT_QUALIFYING",
          target,
        )?.session_key,
      ).toBe(9);
    }
  });
});

describe("buildCompoundUsage", () => {
  it("sums the laps of each compound, most used first", () => {
    const usage = buildCompoundUsage([
      { driver_number: 1, lap_start: 1, lap_end: 5, compound: "MEDIUM" },
      { driver_number: 1, lap_start: 6, lap_end: 8, compound: "SOFT" },
      { driver_number: 1, lap_start: 9, lap_end: 12, compound: "MEDIUM" },
      { driver_number: 1, lap_start: 13, lap_end: 15, compound: null },
    ]).get(1);

    expect(usage).toEqual([
      { compound: "MEDIUM", laps: 9 },
      { compound: "SOFT", laps: 3 },
    ]);
  });
});

describe("buildPracticeResult", () => {
  it("sorts by position and exposes best lap, gap, laps and tyres", () => {
    const result = buildPracticeResult({
      sessionKey: 11227,
      fetchedAt: new Date("2026-03-06T02:40:00Z"),
      sessionResult: [
        {
          position: 2,
          driver_number: 16,
          number_of_laps: 30,
          duration: 80.9,
          gap_to_leader: 0.4,
        },
        {
          position: 1,
          driver_number: 1,
          number_of_laps: 33,
          duration: 80.267,
          gap_to_leader: 0,
        },
      ],
      stints: [
        { driver_number: 1, lap_start: 1, lap_end: 20, compound: "SOFT" },
        { driver_number: 1, lap_start: 21, lap_end: 33, compound: "MEDIUM" },
        { driver_number: 16, lap_start: 1, lap_end: 10, compound: "HARD" },
      ],
      drivers: [
        {
          driver_number: 1,
          name_acronym: "VER",
          full_name: "Max VERSTAPPEN",
          team_name: "Red Bull",
          team_colour: "3671C6",
        },
        {
          driver_number: 16,
          name_acronym: "LEC",
          full_name: "Charles LECLERC",
          team_name: "Ferrari",
          team_colour: "E8002D",
        },
      ],
    });

    expect(result.rows.map((row) => row.code)).toEqual(["VER", "LEC"]);
    expect(result.rows[0]).toMatchObject({
      position: 1,
      bestLapSeconds: 80.267,
      gapSeconds: 0,
      laps: 33,
      teamColorHex: "#3671C6",
      compounds: [
        { compound: "SOFT", laps: 20 },
        { compound: "MEDIUM", laps: 13 },
      ],
    });
    expect(result.rows[1]?.compounds).toEqual([
      { compound: "HARD", laps: 10 },
    ]);
    expect(result.fetchedAtUtc).toBe("2026-03-06T02:40:00.000Z");
  });

  it("keeps unknown drivers readable and drops invalid best laps", () => {
    const result = buildPracticeResult({
      sessionKey: 1,
      sessionResult: [
        { position: 1, driver_number: 99, duration: 0, gap_to_leader: "+1.5" },
      ],
      stints: [],
      drivers: [],
    });
    expect(result.rows[0]).toMatchObject({
      code: "#99",
      bestLapSeconds: null,
      gapSeconds: 1.5,
      compounds: [],
    });
  });
});

describe("buildPracticeResult — sprint shootout segments", () => {
  it("uses the fastest segment and the last completed gap", () => {
    const result = buildPracticeResult({
      sessionKey: 11271,
      sessionResult: [
        {
          position: 1,
          driver_number: 1,
          number_of_laps: 15,
          duration: [88.723, 89.366, 87.869],
          gap_to_leader: [0, 1.033, 0],
        },
        {
          position: 11,
          driver_number: 5,
          number_of_laps: 12,
          duration: [90.561, 89.994, null],
          gap_to_leader: [1.838, 1.661, null],
        },
      ],
      stints: [],
      drivers: [],
    });

    expect(result.rows[0]).toMatchObject({
      bestLapSeconds: 87.869,
      gapSeconds: 0,
    });
    expect(result.rows[1]).toMatchObject({
      bestLapSeconds: 89.994,
      gapSeconds: 1.661,
    });
  });
});

describe("mergeExtraSessions", () => {
  const schedule = [
    {
      type: "FP1" as const,
      startsAtUtc: "2026-03-06T01:30:00.000Z",
      endsAtUtc: "2026-03-06T02:30:00.000Z",
    },
  ];
  const existing = [
    {
      ...schedule[0]!,
      result: {
        sessionKey: 11227,
        fetchedAtUtc: "2026-03-06T02:40:00.000Z",
        rows: [
          {
            position: 1,
            driverNumber: 1,
            code: "VER",
            fullName: "Max VERSTAPPEN",
            teamName: "Red Bull",
            teamColorHex: "#3671C6",
            bestLapSeconds: 80.267,
            gapSeconds: 0,
            laps: 33,
            compounds: [{ compound: "SOFT" as const, laps: 20 }],
          },
        ],
      },
    },
  ];

  it("keeps a cached result for the same scheduled session", () => {
    const merged = mergeExtraSessions(schedule, existing);
    expect(merged[0]?.result?.sessionKey).toBe(11227);
  });

  it("drops the result when the session time moved", () => {
    const merged = mergeExtraSessions(
      [{ ...schedule[0]!, startsAtUtc: "2026-03-07T01:30:00.000Z" }],
      existing,
    );
    expect(merged[0]?.result).toBeUndefined();
  });

  it("survives a malformed existing payload", () => {
    expect(mergeExtraSessions(schedule, { bad: true })[0]?.result).toBe(
      undefined,
    );
  });
});

describe("parseExtraSessionsJson", () => {
  it("keeps schedule and result rows, dropping malformed entries", () => {
    const parsed = parseExtraSessionsJson([
      {
        type: "FP1",
        startsAtUtc: "2026-03-06T01:30:00.000Z",
        endsAtUtc: "2026-03-06T02:30:00.000Z",
        result: {
          sessionKey: 11227,
          fetchedAtUtc: "2026-03-06T02:40:00.000Z",
          rows: [
            {
              position: 1,
              driverNumber: 1,
              code: "VER",
              fullName: "Max VERSTAPPEN",
              teamName: "Red Bull",
              teamColorHex: "#3671C6",
              bestLapSeconds: 80.267,
              gapSeconds: 0,
              laps: 33,
              compounds: [{ compound: "SOFT", laps: 20 }],
            },
          ],
        },
      },
      { type: "FP9", startsAtUtc: "2026-03-06T01:30:00.000Z" },
      { type: "FP2", startsAtUtc: "bad", endsAtUtc: "bad" },
    ]);

    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.result?.rows[0]?.code).toBe("VER");
  });
});

describe("practice formatters", () => {
  it("formats laps and gaps", () => {
    expect(formatLapSeconds(80.267)).toBe("1:20.267");
    expect(formatLapSeconds(59.999)).toBe("0:59.999");
    expect(formatLapSeconds(null)).toBe("—");
    expect(formatGapSeconds(0.421)).toBe("+0.421");
    expect(formatGapSeconds(0)).toBe("—");
    expect(formatGapSeconds(null)).toBe("—");
  });
});
