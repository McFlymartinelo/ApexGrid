import { describe, expect, it } from "vitest";

import {
  buildBalancedTeams,
  canEditLeagueTeams,
  computeMemberTotals,
  computeTeamStandings,
  validateTeamDraft,
  type TeamDraft,
  type TeamScoreRow,
  type TeamSessionRow,
} from "@/lib/teams";

const SESSIONS: TeamSessionRow[] = [
  { id: "s1", order: 1, status: "FINAL" },
  { id: "s2", order: 2, status: "FINAL" },
  { id: "s3", order: 3, status: "PROVISIONAL" },
  { id: "future", order: 4, status: "OPEN" },
];

function score(
  userId: string,
  sessionId: string,
  points: number,
  status: "PROVISIONAL" | "FINAL",
): TeamScoreRow {
  return { userId, sessionId, points, status };
}

describe("computeTeamStandings (§3.2)", () => {
  const scores: TeamScoreRow[] = [
    score("u1", "s1", 10, "FINAL"),
    score("u1", "s2", 20, "FINAL"),
    score("u1", "s3", 5, "PROVISIONAL"),
    score("u2", "s2", 10, "FINAL"),
    score("u2", "s3", 10, "PROVISIONAL"),
    score("u4", "s2", 30, "FINAL"),
    score("u5", "s1", 10, "FINAL"),
    score("u5", "s2", 10, "FINAL"),
  ];

  const teams = [
    { id: "t1", name: "Ferrari", memberUserIds: ["u1", "u2"] },
    { id: "t2", name: "McLaren", memberUserIds: ["u3", "u4", "u5"] },
    { id: "t3", name: "Solo", memberUserIds: ["u3"] },
  ];

  it("averages all members, including members without a grid", () => {
    const standings = computeTeamStandings({ teams, scores, sessions: SESSIONS });
    const ferrari = standings.find((team) => team.teamId === "t1")!;
    const mclaren = standings.find((team) => team.teamId === "t2")!;
    const solo = standings.find((team) => team.teamId === "t3")!;

    expect(ferrari).toMatchObject({
      memberCount: 2,
      totalPoints: 55,
      averageTenths: 275,
      averageOneDecimal: "27,5",
      lastFinalPoints: 30,
      rank: 1,
    });
    expect(mclaren).toMatchObject({
      memberCount: 3,
      totalPoints: 50,
      averageTenths: 167,
      averageOneDecimal: "16,7",
      lastFinalPoints: 40,
    });
    expect(solo).toMatchObject({
      memberCount: 1,
      totalPoints: 0,
      averageTenths: 0,
      lastFinalPoints: 0,
      rank: 3,
    });
    expect(ferrari.members).toEqual([
      { userId: "u1", points: 35, sessions: 3 },
      { userId: "u2", points: 20, sessions: 2 },
    ]);
  });

  it("rounds the average once, in tenths", () => {
    const standings = computeTeamStandings({
      teams: [{ id: "t", name: "T", memberUserIds: ["u1", "u2", "u3"] }],
      scores: [score("u1", "s2", 10, "FINAL")],
      sessions: SESSIONS,
    });
    expect(standings[0]).toMatchObject({
      totalPoints: 10,
      memberCount: 3,
      averageTenths: 33,
      averageOneDecimal: "3,3",
    });
  });

  it("breaks a tie with the last FINAL sum, then alphabetical order", () => {
    const standings = computeTeamStandings({
      teams: [
        { id: "z", name: "Zulu", memberUserIds: ["u1"] },
        { id: "a", name: "Alpha", memberUserIds: ["u2"] },
      ],
      scores: [
        score("u1", "s1", 10, "FINAL"),
        score("u1", "s2", 10, "FINAL"),
        score("u2", "s1", 10, "FINAL"),
      ],
      sessions: SESSIONS,
    });

    expect(standings.map((team) => team.teamId)).toEqual(["z", "a"]);

    const sameLastFinal = computeTeamStandings({
      teams: [
        { id: "z", name: "Zulu", memberUserIds: ["u1"] },
        { id: "a", name: "Alpha", memberUserIds: ["u2"] },
      ],
      scores: [
        score("u1", "s1", 10, "FINAL"),
        score("u2", "s1", 10, "FINAL"),
      ],
      sessions: SESSIONS,
    });
    expect(sameLastFinal.map((team) => team.name)).toEqual(["Alpha", "Zulu"]);
  });

  it("ignores scores of sessions that are not PROVISIONAL or FINAL", () => {
    const standings = computeTeamStandings({
      teams: [{ id: "t", name: "T", memberUserIds: ["u1"] }],
      scores: [
        score("u1", "s1", 10, "FINAL"),
        // The status type only exposes the two counted values; a stale row
        // outside them must not leak into the total.
        { userId: "u1", sessionId: "future", points: 999, status: "OPEN" } as unknown as TeamScoreRow,
      ],
      sessions: SESSIONS,
    });
    expect(standings[0]?.totalPoints).toBe(10);
  });
});

describe("computeMemberTotals", () => {
  it("sums provisional and final points per member", () => {
    const totals = computeMemberTotals([
      score("u1", "s1", 10, "FINAL"),
      score("u1", "s2", 5, "PROVISIONAL"),
      score("u2", "s2", 20, "FINAL"),
    ]);
    expect(totals.get("u1")).toBe(15);
    expect(totals.get("u2")).toBe(20);
    expect(totals.get("u3")).toBeUndefined();
  });
});

describe("buildBalancedTeams (§3.2)", () => {
  const members = [100, 90, 80, 70, 60, 50].map((points, index) => ({
    userId: `u${index + 1}`,
    displayName: `Membre ${index + 1}`,
    points,
  }));

  it("pairs the best with the worst", () => {
    expect(buildBalancedTeams(members)).toEqual([
      ["u1", "u6"],
      ["u2", "u5"],
      ["u3", "u4"],
    ]);
  });

  it("leaves the median player alone with an odd count", () => {
    expect(buildBalancedTeams(members.slice(0, 5))).toEqual([
      ["u1", "u5"],
      ["u2", "u4"],
      ["u3"],
    ]);
  });

  it("handles empty, single and tied members deterministically", () => {
    expect(buildBalancedTeams([])).toEqual([]);
    expect(
      buildBalancedTeams([{ userId: "u1", displayName: "A", points: 3 }]),
    ).toEqual([["u1"]]);
    expect(
      buildBalancedTeams([
        { userId: "b", displayName: "Bravo", points: 10 },
        { userId: "a", displayName: "Alpha", points: 10 },
      ]),
    ).toEqual([["a", "b"]]);
  });
});

describe("canEditLeagueTeams (§3.2)", () => {
  const now = new Date("2026-03-08T14:00:00Z");

  it("is open when no session is in progress", () => {
    expect(canEditLeagueTeams([], now)).toEqual({ editable: true });
    expect(
      canEditLeagueTeams(
        [
          { status: "OPEN", lockAtUtc: new Date("2026-03-08T15:00:00Z") },
          { status: "FINAL", lockAtUtc: new Date("2026-03-01T14:00:00Z") },
        ],
        now,
      ),
    ).toEqual({ editable: true });
  });

  it("allows a future LOCKED session whose odds are not published", () => {
    expect(
      canEditLeagueTeams(
        [
          { status: "LOCKED", lockAtUtc: new Date("2026-03-08T15:00:00Z") },
        ],
        now,
      ),
    ).toEqual({ editable: true });
  });

  it("blocks a locked, live or provisional session", () => {
    for (const status of ["LOCKED", "OPEN", "LIVE", "PROVISIONAL"] as const) {
      expect(
        canEditLeagueTeams(
          [{ status, lockAtUtc: new Date("2026-03-08T13:55:00Z") }],
          now,
        ),
      ).toMatchObject({ editable: false, reason: "SESSION_IN_PROGRESS" });
    }
  });
});

describe("validateTeamDraft (§3.1)", () => {
  const leagueMemberIds = new Set(["u1", "u2", "u3", "u4"]);

  function validate(teams: TeamDraft[]) {
    return validateTeamDraft({ teams, leagueMemberIds });
  }

  it("accepts 1 to 3 distinct members per team", () => {
    const result = validate([
      { name: "  Ferrari ", memberUserIds: ["u1", "u2"] },
      { name: "Solo", memberUserIds: ["u3"] },
    ]);
    expect(result).toMatchObject({
      ok: true,
      teams: [
        { name: "Ferrari", memberUserIds: ["u1", "u2"] },
        { name: "Solo", memberUserIds: ["u3"] },
      ],
    });
  });

  it("rejects empty/duplicate names, bad sizes and unknown members", () => {
    expect(validate([{ name: "", memberUserIds: ["u1"] }])).toMatchObject({
      ok: false,
      reason: "EMPTY_NAME",
    });
    expect(
      validate([
        { name: "A", memberUserIds: ["u1"] },
        { name: "a", memberUserIds: ["u2"] },
      ]),
    ).toMatchObject({ ok: false, reason: "DUPLICATE_NAME" });
    expect(validate([{ name: "A", memberUserIds: [] }])).toMatchObject({
      ok: false,
      reason: "NO_MEMBERS",
    });
    expect(
      validate([{ name: "A", memberUserIds: ["u1", "u2", "u3", "u4"] }]),
    ).toMatchObject({ ok: false, reason: "TOO_MANY_MEMBERS" });
    expect(
      validate([{ name: "A", memberUserIds: ["unknown"] }]),
    ).toMatchObject({ ok: false, reason: "UNKNOWN_MEMBER" });
  });

  it("rejects a member in two teams and a duplicated team id", () => {
    expect(
      validate([
        { name: "A", memberUserIds: ["u1"] },
        { name: "B", memberUserIds: ["u1"] },
      ]),
    ).toMatchObject({ ok: false, reason: "MEMBER_IN_TWO_TEAMS" });

    expect(
      validate([
        { id: "t1", name: "A", memberUserIds: ["u1"] },
        { id: "t1", name: "B", memberUserIds: ["u2"] },
      ]),
    ).toMatchObject({ ok: false, reason: "DUPLICATE_TEAM" });
  });
});
