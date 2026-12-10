import { describe, expect, it } from "vitest";

import {
  pickClosestTeammatePair,
  type DuelCandidateDriver,
} from "@/lib/paddock-duel";
import { isPaddockDuelEditable } from "@/lib/paddock-service";

function driver(
  id: string,
  teamName: string,
  position: number | null,
): DuelCandidateDriver {
  return { driverId: id, externalId: id, teamName, position };
}

describe("pickClosestTeammatePair (§2.1)", () => {
  it("selects the team whose drivers are closest in the championship", () => {
    const pair = pickClosestTeammatePair([
      driver("VER", "Red Bull Racing", 1),
      driver("TSU", "Red Bull Racing", 3),
      driver("LEC", "Ferrari", 5),
      driver("HAM", "Ferrari", 6),
    ]);

    expect(pair).toMatchObject({
      teamName: "Ferrari",
      driverAId: "LEC",
      driverBId: "HAM",
      positionGap: 1,
    });
  });

  it("breaks equal gaps alphabetically for determinism", () => {
    const pair = pickClosestTeammatePair([
      driver("RUS", "Mercedes", 4),
      driver("ANT", "Mercedes", 5),
      driver("ALO", "Aston Martin", 9),
      driver("STR", "Aston Martin", 10),
    ]);

    expect(pair?.teamName).toBe("Aston Martin");
  });

  it("uses the closest pair when a team has three drivers", () => {
    const pair = pickClosestTeammatePair([
      driver("A", "Team X", 10),
      driver("B", "Team X", 12),
      driver("C", "Team X", 11),
    ]);

    expect(pair).toMatchObject({
      driverAId: "A",
      driverBId: "C",
      positionGap: 1,
    });
  });

  it("ignores unranked drivers and returns null without a pair", () => {
    expect(
      pickClosestTeammatePair([
        driver("A", "Team X", null),
        driver("B", "Team X", 3),
        driver("C", "Team Y", null),
      ]),
    ).toBeNull();
  });
});

describe("isPaddockDuelEditable (§2.1)", () => {
  const publishedAt = new Date("2026-03-01T12:00:00Z");

  it("allows an edit only before publication, on a LOCKED session", () => {
    expect(
      isPaddockDuelEditable({ status: "LOCKED", oddsPublishedAt: null }),
    ).toBe(true);
  });

  it("freezes the duel once the odds are published or the session started", () => {
    expect(
      isPaddockDuelEditable({ status: "OPEN", oddsPublishedAt: publishedAt }),
    ).toBe(false);
    expect(
      isPaddockDuelEditable({ status: "LOCKED", oddsPublishedAt: publishedAt }),
    ).toBe(false);
    expect(
      isPaddockDuelEditable({ status: "PROVISIONAL", oddsPublishedAt: null }),
    ).toBe(false);
    expect(
      isPaddockDuelEditable({ status: "FINAL", oddsPublishedAt: null }),
    ).toBe(false);
  });
});
