import { describe, expect, it } from "vitest";

import {
  CHALLENGE_MESSAGE_MAX_LENGTH,
  challengeUiState,
  countRecord,
  normalizeChallengeMessage,
  resolveChallengeOutcome,
} from "@/lib/challenges";

const emptyCategories = {} as never;

describe("resolveChallengeOutcome", () => {
  it("stays pending while the opponent has not picked", () => {
    expect(
      resolveChallengeOutcome({
        challengerDriverExternalId: "VER",
        opponentDriverExternalId: null,
        positionsByDriver: { VER: 1 },
        categoriesByDriver: emptyCategories,
      }),
    ).toBe("PENDING");
  });

  it("stays pending when the payload misses one of the drivers", () => {
    expect(
      resolveChallengeOutcome({
        challengerDriverExternalId: "VER",
        opponentDriverExternalId: "HAM",
        positionsByDriver: { VER: 1 },
        categoriesByDriver: emptyCategories,
      }),
    ).toBe("PENDING");
  });

  it("gives the win to the best classified driver", () => {
    expect(
      resolveChallengeOutcome({
        challengerDriverExternalId: "VER",
        opponentDriverExternalId: "HAM",
        positionsByDriver: { VER: 1, HAM: 4 },
        categoriesByDriver: emptyCategories,
      }),
    ).toBe("CHALLENGER");

    expect(
      resolveChallengeOutcome({
        challengerDriverExternalId: "VER",
        opponentDriverExternalId: "HAM",
        positionsByDriver: { VER: 7, HAM: 2 },
        categoriesByDriver: emptyCategories,
      }),
    ).toBe("OPPONENT");
  });

  it("treats an unclassified driver as beaten", () => {
    expect(
      resolveChallengeOutcome({
        challengerDriverExternalId: "VER",
        opponentDriverExternalId: "HAM",
        positionsByDriver: { VER: null, HAM: 3 },
        categoriesByDriver: emptyCategories,
      }),
    ).toBe("OPPONENT");

    expect(
      resolveChallengeOutcome({
        challengerDriverExternalId: "VER",
        opponentDriverExternalId: "HAM",
        positionsByDriver: { VER: 3, HAM: null },
        categoriesByDriver: emptyCategories,
      }),
    ).toBe("CHALLENGER");
  });

  it("is a draw when both drivers are unclassified", () => {
    expect(
      resolveChallengeOutcome({
        challengerDriverExternalId: "VER",
        opponentDriverExternalId: "HAM",
        positionsByDriver: { VER: null, HAM: null },
        categoriesByDriver: emptyCategories,
      }),
    ).toBe("DRAW");
  });
});

describe("challengeUiState", () => {
  it("maps the outcome relative to the viewer", () => {
    expect(
      challengeUiState({
        direction: "SENT",
        outcome: "CHALLENGER",
        bothPicked: true,
        locked: true,
      }),
    ).toBe("WON");
    expect(
      challengeUiState({
        direction: "RECEIVED",
        outcome: "CHALLENGER",
        bothPicked: true,
        locked: true,
      }),
    ).toBe("LOST");
    expect(
      challengeUiState({
        direction: "RECEIVED",
        outcome: "OPPONENT",
        bothPicked: true,
        locked: true,
      }),
    ).toBe("WON");
  });

  it("waits for the missing pick until the lock", () => {
    expect(
      challengeUiState({
        direction: "SENT",
        outcome: "PENDING",
        bothPicked: false,
        locked: false,
      }),
    ).toBe("AWAITING_THEM");
    expect(
      challengeUiState({
        direction: "RECEIVED",
        outcome: "PENDING",
        bothPicked: false,
        locked: false,
      }),
    ).toBe("AWAITING_YOU");
  });

  it("expires an unanswered challenge after the lock", () => {
    expect(
      challengeUiState({
        direction: "SENT",
        outcome: "PENDING",
        bothPicked: false,
        locked: true,
      }),
    ).toBe("EXPIRED");
  });

  it("locks a complete challenge until the result", () => {
    expect(
      challengeUiState({
        direction: "SENT",
        outcome: "PENDING",
        bothPicked: true,
        locked: false,
      }),
    ).toBe("LOCKED");
  });
});

describe("countRecord", () => {
  it("counts only settled states", () => {
    expect(
      countRecord(["WON", "WON", "LOST", "DRAW", "LOCKED", "AWAITING_YOU"]),
    ).toEqual({ wins: 2, losses: 1, draws: 1 });
  });
});

describe("normalizeChallengeMessage", () => {
  it("collapses whitespace and caps the length", () => {
    expect(normalizeChallengeMessage("  tu   vas   voir  ")).toBe(
      "tu vas voir",
    );
    expect(normalizeChallengeMessage("")).toBeNull();
    expect(normalizeChallengeMessage(null)).toBeNull();
    expect(
      normalizeChallengeMessage("x".repeat(CHALLENGE_MESSAGE_MAX_LENGTH + 20)),
    ).toHaveLength(CHALLENGE_MESSAGE_MAX_LENGTH);
  });
});
