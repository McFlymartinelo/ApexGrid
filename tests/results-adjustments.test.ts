import { describe, expect, it } from "vitest";

import { buildScoreChangePush } from "@/lib/notifications/score-change";
import {
  buildScoreChangeMessage,
  diffSessionScores,
  groupAdjustmentsByUser,
  signedDelta,
} from "@/lib/results/adjustments";

describe("diffSessionScores (§3.2)", () => {
  it("ignores a first score: it is not an adjustment", () => {
    expect(
      diffSessionScores({
        sessionId: "s1",
        existing: [],
        next: [{ userId: "me", pointsAwarded: 78 }],
        reason: "RESULT_CHANGE",
        resultsHash: "hash-1",
      }),
    ).toEqual([]);
  });

  it("is idempotent when the result did not change", () => {
    expect(
      diffSessionScores({
        sessionId: "s1",
        existing: [{ userId: "me", pointsAwarded: 62 }],
        next: [{ userId: "me", pointsAwarded: 62 }],
        reason: "RESULT_CHANGE",
        resultsHash: "hash-1",
      }),
    ).toEqual([]);
  });

  it("writes one delta row per changed player", () => {
    const drafts = diffSessionScores({
      sessionId: "s1",
      existing: [
        { userId: "me", pointsAwarded: 62 },
        { userId: "friend", pointsAwarded: 100 },
        { userId: "stable", pointsAwarded: 40 },
      ],
      next: [
        { userId: "me", pointsAwarded: 78 },
        { userId: "friend", pointsAwarded: 90 },
        { userId: "stable", pointsAwarded: 40 },
      ],
      reason: "RESULT_CHANGE",
      resultsHash: "hash-2",
    });

    expect(drafts).toEqual([
      {
        userId: "me",
        sessionId: "s1",
        oldPoints: 62,
        newPoints: 78,
        delta: 16,
        reason: "RESULT_CHANGE",
        resultsHash: "hash-2",
      },
      {
        userId: "friend",
        sessionId: "s1",
        oldPoints: 100,
        newPoints: 90,
        delta: -10,
        reason: "RESULT_CHANGE",
        resultsHash: "hash-2",
      },
    ]);
  });

  it("keeps the cascade and admin reasons", () => {
    const draft = (reason: "STREAK_CASCADE" | "ADMIN_REOPEN") =>
      diffSessionScores({
        sessionId: "s1",
        existing: [{ userId: "me", pointsAwarded: 10 }],
        next: [{ userId: "me", pointsAwarded: 11 }],
        reason,
        resultsHash: "hash",
      })[0]!;
    expect(draft("STREAK_CASCADE").reason).toBe("STREAK_CASCADE");
    expect(draft("ADMIN_REOPEN").reason).toBe("ADMIN_REOPEN");
  });
});

describe("notification grouping and message (§3.2)", () => {
  it("groups the primary change and its cascade by player", () => {
    const grouped = groupAdjustmentsByUser([
      { userId: "me", delta: 16 },
      { userId: "friend", delta: -10 },
      { userId: "me", delta: 20 },
    ]);
    expect(grouped.get("me")?.length).toBe(2);
    expect(grouped.get("friend")?.length).toBe(1);
  });

  it("builds the generic single-session message", () => {
    expect(
      buildScoreChangeMessage([
        { oldPoints: 62, newPoints: 78, delta: 16 },
      ]),
    ).toEqual({
      title: "Classement officiel modifié",
      body: "Ton score passe de 62 à 78 pts (+16).",
    });
  });

  it("sums several sessions when the streak cascades", () => {
    const message = buildScoreChangeMessage([
      { oldPoints: 720, newPoints: 760, delta: 40 },
      { oldPoints: 610, newPoints: 650, delta: 40 },
    ]);
    expect(message.body).toBe(
      "Ton score passe de 1330 à 1410 pts (+80) sur 2 séances.",
    );
  });

  it("formats a negative delta without a double sign", () => {
    expect(signedDelta(-16)).toBe("-16");
    expect(signedDelta(16)).toBe("+16");
    expect(
      buildScoreChangeMessage([
        { oldPoints: 78, newPoints: 62, delta: -16 },
      ]).body,
    ).toContain("(-16)");
  });

  it("produces a deduplicated push payload without personal data", () => {
    const payload = buildScoreChangePush({
      userId: "me",
      adjustments: [
        {
          userId: "me",
          sessionId: "s1",
          oldPoints: 62,
          newPoints: 78,
          delta: 16,
          reason: "RESULT_CHANGE",
          resultsHash: "hash-2",
        },
      ],
      url: "/gp?gp=g1&session=RACE",
      ref: "hash-2",
    });

    expect(payload).toEqual({
      title: "Classement officiel modifié",
      body: "Ton score passe de 62 à 78 pts (+16).",
      url: "/gp?gp=g1&session=RACE",
      tag: "score-change:hash-2",
    });
    expect(JSON.stringify(payload)).not.toContain("Verstappen");
    expect(JSON.stringify(payload)).not.toContain("@");
  });
});
