import { describe, expect, it } from "vitest";

import { buildOfficialSessionResult } from "@/lib/classification";
import { needsPracticeSync, type ExtraSessionJson } from "@/lib/practice-types";
import { sprintQualifyingFeed } from "@/lib/results/sprint-qualifying";
import { buildFeedResultPayload } from "@/lib/results/types";
import { scorePrediction } from "@/lib/scoring";

const row = (position: number | null, driverNumber: number, code: string) => ({
  position,
  driverNumber,
  code,
  fullName: code,
  teamName: "Team",
  teamColorHex: "#FFFFFF",
  bestLapSeconds: 80,
  gapSeconds: null,
  laps: 10,
  compounds: [],
});

function shootout(
  rows: ReturnType<typeof row>[] | null,
  fetchedAtUtc = "2026-08-21T15:40:00.000Z",
): ExtraSessionJson {
  return {
    type: "SPRINT_QUALIFYING",
    startsAtUtc: "2026-08-21T14:30:00.000Z",
    endsAtUtc: "2026-08-21T15:30:00.000Z",
    result: rows ? { sessionKey: 1, fetchedAtUtc, rows } : null,
  };
}

const driver = (
  externalId: string,
  code: string,
  number: number | null,
  isActive = true,
) => ({ externalId, code, number, isActive });
const drivers = [
  driver("norris", "NOR", 4),
  driver("russell", "RUS", 63),
  driver("leclerc", "LEC", 16),
  driver("reserve", "LEC", 99, false),
];

describe("sprintQualifyingFeed", () => {
  it("maps OpenF1 drivers by code, then by number", () => {
    const feed = sprintQualifyingFeed(
      [shootout([row(1, 1, "NOR"), row(2, 63, "#63"), row(3, 16, "LEC"), row(4, 77, "XXX")])],
      drivers,
    );
    expect(feed?.rows.map((entry) => entry.driverExternalId)).toEqual([
      "norris",
      "russell",
      "leclerc",
      "openf1:77",
    ]);
    expect(feed?.poleDriverExternalId).toBe("norris");
  });

  it("waits for the classification", () => {
    expect(sprintQualifyingFeed([shootout(null)], drivers)).toBeNull();
    expect(sprintQualifyingFeed(null, drivers)).toBeNull();
  });

  it("scores a top 3 like qualifying", () => {
    const feed = sprintQualifyingFeed(
      [shootout([row(1, 4, "NOR"), row(2, 63, "RUS"), row(3, 16, "LEC")])],
      drivers,
    )!;
    const payload = buildFeedResultPayload("SPRINT_QUALIFYING", feed, null);
    const score = scorePrediction({
      sessionType: "SPRINT_QUALIFYING",
      picks: {
        p1: "norris",
        p2: "leclerc",
        p3: "russell",
        pole: null,
        fastest_lap: null,
        dnf: null,
      },
      odds: drivers.slice(0, 3).map(({ externalId }) => ({
        driverExternalId: externalId,
        podiumOdd: "2.00",
        poleOdd: "2.00",
        fastestLapOdd: "2.00",
        dnfOdd: "2.00",
      })),
      result: buildOfficialSessionResult(payload),
    });
    expect(score.complete).toBe(true);
    expect(score.lines.map((line) => line.outcome)).toEqual([
      "EXACT_POSITION",
      "OTHER_PODIUM_POSITION",
      "OTHER_PODIUM_POSITION",
    ]);
  });
});

describe("needsPracticeSync", () => {
  const at = (iso: string) => new Date(iso);
  const rows = [row(1, 4, "NOR")];

  it("reads a finished session once, then sprint qualifying the next day", () => {
    expect(needsPracticeSync(shootout(null), at("2026-08-21T15:00:00Z"))).toBe(false);
    expect(needsPracticeSync(shootout(null), at("2026-08-21T15:40:00Z"))).toBe(true);
    expect(needsPracticeSync(shootout(rows), at("2026-08-21T18:00:00Z"))).toBe(false);
    expect(needsPracticeSync(shootout(rows), at("2026-08-22T04:00:00Z"))).toBe(true);
    expect(
      needsPracticeSync(
        shootout(rows, "2026-08-22T04:00:00.000Z"),
        at("2026-08-22T04:15:00Z"),
      ),
    ).toBe(false);
    expect(
      needsPracticeSync(
        { ...shootout(rows), type: "FP1" },
        at("2026-08-22T04:00:00Z"),
      ),
    ).toBe(false);
  });
});
