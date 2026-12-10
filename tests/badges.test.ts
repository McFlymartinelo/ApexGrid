import { describe, expect, it } from "vitest";

import {
  computeLeagueBadges,
  type BadgeMemberInput,
  type DriverResultStatus,
} from "@/lib/badges";
import type { BetKey } from "@/lib/domain";
import type { ScoreBreakdownLine } from "@/lib/scoring";

function line(
  bet: BetKey,
  odd: string,
  points: number,
  outcome: ScoreBreakdownLine["outcome"] = "WIN",
): ScoreBreakdownLine {
  return {
    bet,
    driverExternalId: "X",
    odd,
    basePoints: 25,
    percentage: points > 0 ? 100 : null,
    points,
    outcome,
  };
}

function member(
  userId: string,
  submittedAtIso: string,
  picks: BadgeMemberInput["picks"],
  lines: ScoreBreakdownLine[] = [],
): BadgeMemberInput {
  return {
    userId,
    submittedAtUtc: new Date(submittedAtIso),
    picks,
    lines,
  };
}

const EMPTY_PICKS: BadgeMemberInput["picks"] = {
  p1: null,
  p2: null,
  p3: null,
  pole: null,
  fastest_lap: null,
  dnf: null,
};

const PODIUM: [string, string, string] = ["VER", "NOR", "LEC"];

const STATUS: DriverResultStatus[] = [
  { driverExternalId: "VER", category: "FINISHER", lapsCompleted: 78 },
  { driverExternalId: "NOR", category: "FINISHER", lapsCompleted: 78 },
  { driverExternalId: "LEC", category: "FINISHER", lapsCompleted: 77 },
  { driverExternalId: "STR", category: "DNF", lapsCompleted: 12 },
  { driverExternalId: "GAS", category: "DNF", lapsCompleted: 4 },
  { driverExternalId: "BOR", category: "DNS", lapsCompleted: null },
  { driverExternalId: "HUL", category: "DSQ", lapsCompleted: 40 },
];

describe("LE_NEZ_CREUX", () => {
  it("awards the winning line with the highest odd", () => {
    const members = [
      member("a", "2026-06-01T10:00:00Z", EMPTY_PICKS, [
        line("p1", "2.50", 78),
        line("pole", "3.10", 46),
      ]),
      member("b", "2026-06-01T10:05:00Z", EMPTY_PICKS, [
        line("p3", "9.50", 297),
        line("dnf", "2.20", 44),
      ]),
    ];

    const awards = computeLeagueBadges({
      members,
      podium: PODIUM,
      driverStatus: STATUS,
    });
    const nez = awards.find((award) => award.badgeType === "LE_NEZ_CREUX");
    expect(nez?.userId).toBe("b");
    expect(nez?.valueJson).toEqual({
      bet: "p3",
      odd: "9.50",
      points: 297,
    });
  });

  it("ties on odd with more points, then the oldest grid", () => {
    const sameOdd = [
      member("more-points", "2026-06-01T10:10:00Z", EMPTY_PICKS, [
        line("p1", "5.00", 156),
      ]),
      member("fewer-points", "2026-06-01T10:00:00Z", EMPTY_PICKS, [
        line("p2", "5.00", 100),
      ]),
    ];
    expect(
      computeLeagueBadges({
        members: sameOdd,
        podium: PODIUM,
        driverStatus: STATUS,
      }).find((award) => award.badgeType === "LE_NEZ_CREUX")?.userId,
    ).toBe("more-points");

    const oldest = [
      member("newer", "2026-06-01T10:10:00Z", EMPTY_PICKS, [
        line("p1", "5.00", 156),
      ]),
      member("older", "2026-06-01T10:00:00Z", EMPTY_PICKS, [
        line("p2", "5.00", 156),
      ]),
    ];
    expect(
      computeLeagueBadges({
        members: oldest,
        podium: PODIUM,
        driverStatus: STATUS,
      }).find((award) => award.badgeType === "LE_NEZ_CREUX")?.userId,
    ).toBe("older");
  });

  it("ignores lines with no points", () => {
    const awards = computeLeagueBadges({
      members: [
        member("a", "2026-06-01T10:00:00Z", EMPTY_PICKS, [
          line("p1", "9.00", 0, "MISS"),
          line("p2", "2.00", 50),
        ]),
        member("b", "2026-06-01T10:01:00Z", EMPTY_PICKS, [
          line("p3", "1.50", 30),
        ]),
      ],
      podium: PODIUM,
      driverStatus: STATUS,
    });
    expect(
      awards.find((award) => award.badgeType === "LE_NEZ_CREUX")?.userId,
    ).toBe("a");
  });
});

describe("LE_CHAT_NOIR", () => {
  it("awards the DNF with the fewest laps", () => {
    const members = [
      member("a", "2026-06-01T10:00:00Z", {
        ...EMPTY_PICKS,
        p1: "STR",
      }),
      member("b", "2026-06-01T10:05:00Z", {
        ...EMPTY_PICKS,
        p2: "GAS",
      }),
    ];
    const awards = computeLeagueBadges({
      members,
      podium: PODIUM,
      driverStatus: STATUS,
    });
    expect(
      awards.find((award) => award.badgeType === "LE_CHAT_NOIR")?.userId,
    ).toBe("b");
  });

  it("counts DNS as zero laps, even without lap data", () => {
    const awards = computeLeagueBadges({
      members: [
        member("dnf", "2026-06-01T10:00:00Z", {
          ...EMPTY_PICKS,
          p1: "GAS",
        }),
        member("dns", "2026-06-01T10:05:00Z", {
          ...EMPTY_PICKS,
          p3: "BOR",
        }),
      ],
      podium: PODIUM,
      driverStatus: STATUS,
    });
    const chat = awards.find((award) => award.badgeType === "LE_CHAT_NOIR");
    expect(chat?.userId).toBe("dns");
    expect(chat?.valueJson).toMatchObject({
      category: "DNS",
      lapsCompleted: null,
    });
  });

  it("ties on laps with the oldest grid", () => {
    const awards = computeLeagueBadges({
      members: [
        member("newer", "2026-06-01T10:10:00Z", {
          ...EMPTY_PICKS,
          p1: "STR",
        }),
        member("older", "2026-06-01T10:00:00Z", {
          ...EMPTY_PICKS,
          p3: "STR",
        }),
      ],
      podium: PODIUM,
      driverStatus: STATUS,
    });
    expect(
      awards.find((award) => award.badgeType === "LE_CHAT_NOIR")?.userId,
    ).toBe("older");
  });

  it("does not award a non-finisher predicted only on the DNF bet", () => {
    const awards = computeLeagueBadges({
      members: [
        member("a", "2026-06-01T10:00:00Z", {
          ...EMPTY_PICKS,
          dnf: "STR",
        }),
        member("b", "2026-06-01T10:01:00Z", {
          ...EMPTY_PICKS,
          p1: "VER",
        }),
      ],
      podium: PODIUM,
      driverStatus: STATUS,
    });
    expect(
      awards.find((award) => award.badgeType === "LE_CHAT_NOIR"),
    ).toBeUndefined();
  });
});

describe("L'ÉTERNEL SECOND", () => {
  it("awards every player with the podium set and zero exact position", () => {
    const awards = computeLeagueBadges({
      members: [
        member("a", "2026-06-01T10:00:00Z", {
          ...EMPTY_PICKS,
          p1: "NOR",
          p2: "LEC",
          p3: "VER",
        }),
        member("b", "2026-06-01T10:01:00Z", {
          ...EMPTY_PICKS,
          p1: "LEC",
          p2: "VER",
          p3: "NOR",
        }),
        member("exact", "2026-06-01T10:02:00Z", {
          ...EMPTY_PICKS,
          p1: "VER",
          p2: "NOR",
          p3: "LEC",
        }),
      ],
      podium: PODIUM,
      driverStatus: STATUS,
    });
    const winners = awards
      .filter((award) => award.badgeType === "L_ETERNEL_SECOND")
      .map((award) => award.userId)
      .sort();
    expect(winners).toEqual(["a", "b"]);
  });

  it("does nothing when the podium is incomplete", () => {
    const awards = computeLeagueBadges({
      members: [
        member("a", "2026-06-01T10:00:00Z", {
          ...EMPTY_PICKS,
          p1: "NOR",
          p2: "LEC",
          p3: "VER",
        }),
        member("b", "2026-06-01T10:01:00Z", {
          ...EMPTY_PICKS,
          p1: "LEC",
          p2: "VER",
          p3: "NOR",
        }),
      ],
      podium: [null, null, null],
      driverStatus: STATUS,
    });
    expect(
      awards.some((award) => award.badgeType === "L_ETERNEL_SECOND"),
    ).toBe(false);
  });
});

describe("league threshold", () => {
  it("requires at least two members with a grid", () => {
    expect(
      computeLeagueBadges({
        members: [
          member("only", "2026-06-01T10:00:00Z", {
            ...EMPTY_PICKS,
            p1: "NOR",
            p2: "LEC",
            p3: "VER",
          }, [line("p1", "9.00", 300)]),
        ],
        podium: PODIUM,
        driverStatus: STATUS,
      }),
    ).toEqual([]);
  });
});
