import { describe, expect, it } from "vitest";

import {
  buildMorningPush,
  buildScoreReadyPush,
  buildStartPush,
  dueStartEvents,
  missingPicks,
  morningWindow,
  type SessionRef,
} from "@/lib/notifications/session-push";

const TZ = "Europe/Paris";
const at = (iso: string) => new Date(iso);

function session(
  type: SessionRef["type"],
  startsAt: string,
  poleLock?: string,
): SessionRef {
  return {
    id: type.toLowerCase(),
    type,
    grandPrixId: "gp",
    grandPrixName: "Grand Prix de Belgique",
    grandPrixCountry: "Belgique",
    startsAtUtc: at(startsAt),
    lockAtUtc: at(startsAt),
    poleLockAtUtc: poleLock ? at(poleLock) : null,
  };
}

// Summer: Paris is UTC+2.
const sprintQualifying = session("SPRINT_QUALIFYING", "2026-07-17T14:30:00Z");
const sprint = session("SPRINT", "2026-07-18T10:00:00Z", "2026-07-17T14:30:00Z");
const qualifying = session("QUALIFYING", "2026-07-18T14:00:00Z");
const race = session("RACE", "2026-07-19T13:00:00Z", "2026-07-18T14:00:00Z");
const weekend = [sprintQualifying, sprint, qualifying, race];
const NONE = new Map<string, { hasPole: boolean }>();

describe("morningWindow", () => {
  it("only opens from 9:00 to noon, local time, in summer and winter", () => {
    expect(morningWindow(at("2026-07-18T06:59:00Z"), TZ)).toBeNull();
    expect(morningWindow(at("2026-07-18T07:00:00Z"), TZ)).not.toBeNull();
    expect(morningWindow(at("2026-07-18T10:00:00Z"), TZ)).toBeNull();
    expect(morningWindow(at("2026-12-05T07:59:00Z"), TZ)).toBeNull();
    expect(morningWindow(at("2026-12-05T08:00:00Z"), TZ)).not.toBeNull();
  });

  it("covers the coming night and hands over to the next morning", () => {
    expect(morningWindow(at("2026-07-18T07:05:00Z"), TZ)).toEqual({
      day: "2026-07-18",
      from: at("2026-07-18T08:05:00Z"),
      to: at("2026-07-19T08:00:00Z"),
    });
  });
});

describe("buildMorningPush", () => {
  it("groups what shares a deadline and opens the first grid", () => {
    const push = buildMorningPush(
      missingPicks([race, qualifying], NONE).slice(0, 2),
      "2026-07-18",
      TZ,
    );
    expect(push.body).toBe(
      "🇧🇪 GP de Belgique, à valider avant :\n16:00 · Qualifications + Pole de la Course",
    );
    expect(push.url).toBe("/grid?gp=gp&session=QUALIFYING");
  });

  it("says when the deadline is the next day", () => {
    const early = session("QUALIFYING", "2026-07-19T04:00:00Z");
    expect(
      buildMorningPush(missingPicks([early], NONE), "2026-07-18", TZ).body,
    ).toContain("\nDemain 06:00 · Qualifications");
  });
});

describe("missingPicks", () => {
  it("closes each grid at its own start, the pole earlier", () => {
    expect(
      missingPicks(weekend, NONE).map((todo) => [
        todo.label,
        todo.deadline.toISOString(),
      ]),
    ).toEqual([
      ["Qualifications sprint", "2026-07-17T14:30:00.000Z"],
      ["Pole du Sprint", "2026-07-17T14:30:00.000Z"],
      ["Course Sprint", "2026-07-18T10:00:00.000Z"],
      ["Qualifications", "2026-07-18T14:00:00.000Z"],
      ["Pole de la Course", "2026-07-18T14:00:00.000Z"],
      ["Course Principale", "2026-07-19T13:00:00.000Z"],
    ]);
  });

  it("only asks for the pole when the grid is saved without it", () => {
    const labels = (hasPole: boolean) =>
      missingPicks([race], new Map([["race", { hasPole }]])).map(
        (todo) => todo.label,
      );
    expect(labels(false)).toEqual(["Pole de la Course"]);
    expect(labels(true)).toEqual([]);
  });
});

describe("dueStartEvents", () => {
  const labels = (iso: string) =>
    dueStartEvents(weekend, at(iso)).map((event) => event.label);

  it("announces the four starts of a sprint weekend 1 h before", () => {
    expect(labels("2026-07-17T13:30:00Z")).toEqual(["Qualifications sprint"]);
    expect(labels("2026-07-18T09:00:00Z")).toEqual(["Course Sprint"]);
    expect(labels("2026-07-18T13:00:00Z")).toEqual(["Qualifications"]);
    expect(labels("2026-07-19T12:00:00Z")).toEqual(["Course Principale"]);
  });

  it("stays silent earlier and once started", () => {
    expect(labels("2026-07-19T11:55:00Z")).toEqual([]);
    expect(labels("2026-07-19T13:00:00Z")).toEqual([]);
  });
});

describe("buildStartPush", () => {
  function push(now: string, saved: Record<string, boolean> = {}) {
    const [event] = dueStartEvents(weekend, at(now));
    return buildStartPush({
      event: event!,
      openSessions: weekend,
      grids: new Map(
        Object.entries(saved).map(([id, hasPole]) => [id, { hasPole }]),
      ),
      now: at(now),
      timeZone: TZ,
    });
  }

  it("asks for the grid and the sprint pole before sprint qualifying", () => {
    const result = push("2026-07-17T13:30:00Z");
    expect(result.title).toBe("⏱️ Qualifications sprint dans 1 h");
    expect(result.action).toBe("Faire ma grille");
    expect(result.body).toContain(
      "🇧🇪 GP de Belgique, départ à 16:30\n✏️ À valider : Qualifications sprint + Pole du Sprint",
    );
    expect(result.url).toBe("/grid?gp=gp&session=SPRINT_QUALIFYING");
    expect(
      push("2026-07-17T13:30:00Z", { sprint_qualifying: false, sprint: true })
        .body,
    ).toContain("départ à 16:30\n✅ Grille validée, modifiable jusqu'au départ");
  });

  it("never asks for the race grid at qualifying, only its pole", () => {
    expect(push("2026-07-18T13:00:00Z", { qualifying: false }).body).toContain(
      "départ à 16:00\n✏️ À valider : Pole de la Course",
    );
    expect(
      push("2026-07-18T13:00:00Z", { qualifying: false, race: true }).body,
    ).toContain("✅ Grille validée, modifiable jusqu'au départ");
  });

  it("asks for the race grid 1 h before the race", () => {
    const result = push("2026-07-19T12:00:00Z");
    expect(result.body).toContain("départ à 15:00\n✏️ À valider : Course Principale");
    expect(result.url).toBe("/grid?gp=gp&session=RACE");
  });

  it("gives the real delay when sent late", () => {
    expect(push("2026-07-19T12:40:00Z").title).toBe(
      "⏱️ Course Principale dans 20 min",
    );
  });
});

it("points the score push to the session result", () => {
  expect(buildScoreReadyPush(sprint).url).toBe("/gp?gp=gp&session=SPRINT");
});
