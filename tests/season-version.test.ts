import { describe, expect, it } from "vitest";

import {
  buildSeasonVersion,
  type SessionVersionRow,
} from "../src/lib/season-version";
import { closedGridMessage } from "../src/lib/session-messages";

const at = (time: string) => new Date(`2026-07-04T${time}:00Z`);

const session: SessionVersionRow = {
  id: "race",
  status: "OPEN",
  lockAtUtc: at("12:00"),
  revealAtUtc: at("13:55"),
  startsAtUtc: at("14:00"),
  endsAtUtc: at("16:00"),
  openf1SessionKey: null,
  hasLiveState: false,
  oddsPublishedAt: at("08:00"),
  resultsFetchedAt: null,
  extraSessions: null,
};

const version = (now: Date, change: Partial<SessionVersionRow> = {}) =>
  buildSeasonVersion([{ ...session, ...change }], now);

describe("buildSeasonVersion", () => {
  it("stays the same while nothing happens", () => {
    expect(version(at("11:00"))).toBe(version(at("11:59")));
  });

  it("changes when the clock locks the session, before the worker", () => {
    expect(version(at("12:00"))).not.toBe(version(at("11:59")));
  });

  it("does not change again when the worker stores that lock", () => {
    expect(version(at("12:01"), { status: "LOCKED" })).toBe(
      version(at("12:00")),
    );
  });

  it("changes when the grids are revealed", () => {
    expect(version(at("13:55"))).not.toBe(version(at("13:54")));
  });

  it("changes with a result, then with its correction", () => {
    const now = at("17:00");
    const versions = [
      version(now, { status: "LOCKED" }),
      version(now, { status: "PROVISIONAL", resultsFetchedAt: at("16:10") }),
      version(now, { status: "PROVISIONAL", resultsFetchedAt: at("16:40") }),
      version(now, { status: "FINAL", resultsFetchedAt: at("16:40") }),
    ];
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("changes when the first live snapshot arrives", () => {
    const live = { status: "LIVE" as const, openf1SessionKey: 1 };
    expect(version(at("14:01"), { ...live, hasLiveState: true })).not.toBe(
      version(at("14:01"), live),
    );
  });
});

describe("closedGridMessage", () => {
  const base = {
    status: "LOCKED" as const,
    oddsPublished: true,
    hasPrediction: true,
    hasResult: false,
    unsavedChanges: false,
  };

  it("tells the player that the grid is safe", () => {
    expect(closedGridMessage(base).text).toContain("bien enregistrée");
  });

  it("tells the player that an unsaved grid was too late", () => {
    expect(
      closedGridMessage({
        ...base,
        hasPrediction: false,
        unsavedChanges: true,
      }).text,
    ).toContain("pas été enregistrée à temps");
  });

  it("never shows a technical status", () => {
    for (const status of ["LOCKED", "LIVE", "PROVISIONAL", "FINAL"] as const) {
      for (const hasResult of [true, false]) {
        const { title, text } = closedGridMessage({
          ...base,
          status,
          hasResult,
        });
        expect(`${title} ${text}`).not.toMatch(
          /LOCKED|LIVE|PROVISIONAL|FINAL|serveur|409/,
        );
      }
    }
  });
});
