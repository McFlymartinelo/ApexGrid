import { describe, expect, it } from "vitest";

import type { NormalizedResultRow } from "@/lib/classification";
import {
  buildManualResultPayload,
  hashResultPayload,
  parseStoredResultPayload,
  type StoredResultPayload,
} from "@/lib/results/types";

function row(
  driverExternalId: string,
  position: number | null,
  status = "Finished",
  fastestLapRank: number | null = null,
): NormalizedResultRow {
  return { driverExternalId, position, status, fastestLapRank };
}

function payload(rows: NormalizedResultRow[]): StoredResultPayload {
  return {
    sessionType: "RACE",
    rows,
    poleDriverExternalId: "LEC",
    fastestLapDataAvailable: true,
  };
}

describe("hashResultPayload", () => {
  it("hashes the same classification identically regardless of row order", () => {
    const first = payload([
      row("LEC", 1, "Finished", 1),
      row("VER", 2),
      row("STR", null, "Retired"),
    ]);
    const second = payload([
      row("STR", null, "Retired"),
      row("VER", 2),
      row("LEC", 1, "Finished", 1),
    ]);

    expect(hashResultPayload(first)).toBe(hashResultPayload(second));
  });

  it("changes when a position, status or fastest lap changes", () => {
    const base = payload([row("LEC", 1), row("VER", 2)]);

    expect(hashResultPayload(base)).not.toBe(
      hashResultPayload(payload([row("LEC", 1), row("VER", 3)])),
    );
    expect(hashResultPayload(base)).not.toBe(
      hashResultPayload(payload([row("LEC", 1, "Disqualified"), row("VER", 2)])),
    );
    expect(hashResultPayload(base)).not.toBe(
      hashResultPayload(payload([row("LEC", 1, "Finished", 1), row("VER", 2)])),
    );
  });

  it("parses a stored payload and rejects malformed json", () => {
    const valid = payload([row("LEC", 1)]);
    expect(parseStoredResultPayload(valid)?.rows).toHaveLength(1);
    expect(parseStoredResultPayload({ rows: "nope" })).toBeNull();
    expect(parseStoredResultPayload(null)).toBeNull();
  });

  it("keeps legacy hashes stable and changes once events resolve", () => {
    const legacy = payload([row("LEC", 1), row("VER", 2)]);

    expect(hashResultPayload({ ...legacy, events: null })).toBe(
      hashResultPayload(legacy),
    );

    const resolved: StoredResultPayload = {
      ...legacy,
      events: { safetyCarDeployed: true, source: "OPENF1" },
    };
    expect(hashResultPayload(resolved)).not.toBe(hashResultPayload(legacy));
    expect(
      hashResultPayload({
        ...resolved,
        events: { safetyCarDeployed: false, source: "MANUAL" },
      }),
    ).not.toBe(hashResultPayload(resolved));
  });

  it("parses the V2 events block and defaults it to null", () => {
    const valid = payload([row("LEC", 1)]);
    expect(parseStoredResultPayload(valid)?.events).toBeNull();

    const resolved = {
      ...valid,
      events: { safetyCarDeployed: false, source: "MANUAL" },
    };
    expect(parseStoredResultPayload(resolved)?.events).toEqual({
      safetyCarDeployed: false,
      source: "MANUAL",
    });
  });
});

describe("buildManualResultPayload", () => {
  it("builds podium, pole, fastest lap and DNF rows", () => {
    const { payload: built, hash } = buildManualResultPayload({
      sessionType: "RACE",
      p1: "LEC",
      p2: "NOR",
      p3: "VER",
      pole: "LEC",
      fastestLap: "NOR",
      dnf: ["STR", "STR", "GAS"],
    });

    expect(built.rows.map((entry) => entry.driverExternalId)).toEqual([
      "LEC",
      "NOR",
      "VER",
      "STR",
      "GAS",
    ]);
    expect(built.rows[1]?.fastestLapRank).toBe(1);
    expect(built.rows.filter((entry) => entry.status === "Retired")).toHaveLength(
      2,
    );
    expect(built.poleDriverExternalId).toBe("LEC");
    expect(built.fastestLapDataAvailable).toBe(true);
    expect(hash).toBe(hashResultPayload(built));
  });

  it("uses the winner as pole for a qualifying session", () => {
    const { payload: built } = buildManualResultPayload({
      sessionType: "QUALIFYING",
      p1: "LEC",
      p2: "NOR",
      p3: "VER",
      pole: null,
      fastestLap: null,
      dnf: [],
    });

    expect(built.poleDriverExternalId).toBe("LEC");
    expect(built.fastestLapDataAvailable).toBe(false);
  });

  it("adds a fastest-lap-only finisher row when needed", () => {
    const { payload: built } = buildManualResultPayload({
      sessionType: "RACE",
      p1: "LEC",
      p2: "NOR",
      p3: "VER",
      pole: "LEC",
      fastestLap: "HAM",
      dnf: [],
    });

    const hamilton = built.rows.find(
      (entry) => entry.driverExternalId === "HAM",
    );
    expect(hamilton).toMatchObject({
      position: null,
      status: "Finished",
      fastestLapRank: 1,
    });
  });

  it("rejects duplicate podium drivers, podium DNFs and DNF fastest laps", () => {
    expect(() =>
      buildManualResultPayload({
        sessionType: "RACE",
        p1: "LEC",
        p2: "LEC",
        p3: "VER",
        pole: null,
        fastestLap: null,
        dnf: [],
      }),
    ).toThrow(/distinct/i);

    expect(() =>
      buildManualResultPayload({
        sessionType: "RACE",
        p1: "LEC",
        p2: "NOR",
        p3: "VER",
        pole: null,
        fastestLap: null,
        dnf: ["NOR"],
      }),
    ).toThrow(/podium/i);

    expect(() =>
      buildManualResultPayload({
        sessionType: "RACE",
        p1: "LEC",
        p2: "NOR",
        p3: "VER",
        pole: null,
        fastestLap: "STR",
        dnf: ["STR"],
      }),
    ).toThrow(/finisher/i);
  });
});
