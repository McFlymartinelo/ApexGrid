import { describe, expect, it } from "vitest";

import {
  normalizeCalendar,
  normalizeDrivers,
  normalizeQualifying,
  normalizeRace,
  normalizeSprint,
  parseJolpicaUtc,
} from "@/lib/jolpica/normalize";
import type {
  CalendarRaceJson,
  QualifyingRaceJson,
  RaceResultJson,
  SprintRaceJson,
} from "@/lib/jolpica/schemas";

const circuit = {
  circuitId: "spa",
  circuitName: "Circuit de Spa-Francorchamps",
  Location: { country: "Belgium", locality: "Spa" },
};

function race(overrides: Partial<CalendarRaceJson> = {}): CalendarRaceJson {
  return {
    season: "2026",
    round: "12",
    raceName: "Belgian Grand Prix",
    Circuit: circuit,
    date: "2026-07-26",
    time: "13:00:00Z",
    ...overrides,
  };
}

describe("parseJolpicaUtc", () => {
  it("parses date and time as UTC and treats Z suffixes", () => {
    expect(parseJolpicaUtc("2026-07-26", "13:00:00Z")?.toISOString()).toBe(
      "2026-07-26T13:00:00.000Z",
    );
    expect(parseJolpicaUtc("2026-07-26", "13:00:00")?.toISOString()).toBe(
      "2026-07-26T13:00:00.000Z",
    );
  });

  it("returns null when the time is missing or invalid", () => {
    expect(parseJolpicaUtc("2026-07-26", undefined)).toBeNull();
    expect(parseJolpicaUtc("2026-07-26", "not-a-time")).toBeNull();
  });
});

describe("normalizeCalendar", () => {
  it("builds qualifying, sprint and race sessions with lock rules", () => {
    const plan = normalizeCalendar(
      [
        race({
          Qualifying: { date: "2026-07-25", time: "14:00:00Z" },
          Sprint: { date: "2026-07-25", time: "10:00:00Z" },
          SprintShootout: { date: "2026-07-24", time: "15:30:00Z" },
        }),
      ],
      2026,
    );

    expect(plan.warnings).toEqual([]);
    const grandPrix = plan.grandsPrix[0]!;
    expect(grandPrix.externalId).toBe("jolpica:2026:12");
    expect(grandPrix.circuitExternalId).toBe("spa");
    expect(grandPrix.timezone).toBe("Europe/Brussels");
    expect(grandPrix.sessions.map((session) => session.type)).toEqual([
      "QUALIFYING",
      "SPRINT_QUALIFYING",
      "SPRINT",
      "RACE",
    ]);

    const [qualifying, shootout, sprint, main] = grandPrix.sessions;
    expect(shootout?.startsAtUtc.toISOString()).toBe(
      "2026-07-24T15:30:00.000Z",
    );
    expect(shootout?.lockAtUtc).toEqual(shootout?.startsAtUtc);
    expect(qualifying?.lockAtUtc.toISOString()).toBe(
      "2026-07-25T14:00:00.000Z",
    );
    expect(sprint?.startsAtUtc.toISOString()).toBe("2026-07-25T10:00:00.000Z");
    // Each grid locks when its own session starts.
    expect(sprint?.lockAtUtc.toISOString()).toBe("2026-07-25T10:00:00.000Z");
    expect(main?.lockAtUtc.toISOString()).toBe("2026-07-26T13:00:00.000Z");
    expect(main?.endsAtUtc.toISOString()).toBe("2026-07-26T15:00:00.000Z");
  });

  it("supports SprintQualifying as the shootout alias", () => {
    const plan = normalizeCalendar(
      [
        race({
          Qualifying: { date: "2026-07-25", time: "14:00:00Z" },
          Sprint: { date: "2026-07-25", time: "10:00:00Z" },
          SprintQualifying: { date: "2026-07-24", time: "16:00:00Z" },
        }),
      ],
      2026,
    );

    const shootout = plan.grandsPrix[0]!.extraSessions.find(
      (session) => session.type === "SPRINT_QUALIFYING",
    );
    expect(shootout?.startsAtUtc.toISOString()).toBe(
      "2026-07-24T16:00:00.000Z",
    );
  });

  it("collects free practices and the shootout as extra sessions", () => {
    const plan = normalizeCalendar(
      [
        race({
          FirstPractice: { date: "2026-07-24", time: "11:30:00Z" },
          SecondPractice: { date: "2026-07-24", time: "15:00:00Z" },
          ThirdPractice: { date: "2026-07-25", time: "10:30:00Z" },
          Qualifying: { date: "2026-07-25", time: "14:00:00Z" },
          Sprint: { date: "2026-07-25", time: "10:00:00Z" },
          SprintShootout: { date: "2026-07-24", time: "15:30:00Z" },
        }),
      ],
      2026,
    );

    const extras = plan.grandsPrix[0]!.extraSessions;
    expect(extras.map((session) => session.type)).toEqual([
      "FP1",
      "FP2",
      "FP3",
      "SPRINT_QUALIFYING",
    ]);
    expect(extras[0]?.startsAtUtc.toISOString()).toBe(
      "2026-07-24T11:30:00.000Z",
    );
    expect(extras[0]?.endsAtUtc.toISOString()).toBe(
      "2026-07-24T12:30:00.000Z",
    );
    expect(extras[3]?.startsAtUtc.toISOString()).toBe(
      "2026-07-24T15:30:00.000Z",
    );
  });

  it("omits extra sessions when Jolpica has no practice times", () => {
    const plan = normalizeCalendar([race()], 2026);
    expect(plan.grandsPrix[0]!.extraSessions).toEqual([]);
  });

  it("falls back to the race start when qualifying is missing", () => {
    const plan = normalizeCalendar([race()], 2026);
    expect(plan.warnings.join(" ")).toMatch(/qualifying/i);

    const main = plan.grandsPrix[0]!.sessions.find(
      (session) => session.type === "RACE",
    );
    expect(main?.lockAtUtc.toISOString()).toBe("2026-07-26T13:00:00.000Z");
    expect(
      plan.grandsPrix[0]!.sessions.some(
        (session) => session.type === "QUALIFYING",
      ),
    ).toBe(false);
  });

  it("skips races without a usable round or race time", () => {
    const plan = normalizeCalendar(
      [
        race({ round: "x" }),
        race({ round: "13", time: undefined }),
        race({ round: "14" }),
      ],
      2026,
    );

    expect(plan.grandsPrix).toHaveLength(1);
    expect(plan.grandsPrix[0]!.round).toBe(14);
    expect(plan.warnings).toHaveLength(3);
    expect(plan.warnings.join(" ")).toMatch(/Invalid round/);
    expect(plan.warnings.join(" ")).toMatch(/Missing race time/);
    expect(plan.warnings.join(" ")).toMatch(/Missing qualifying time/);
  });

  it("sorts the calendar by round", () => {
    const plan = normalizeCalendar(
      [race({ round: "14" }), race({ round: "12" })],
      2026,
    );
    expect(plan.grandsPrix.map((entry) => entry.round)).toEqual([12, 14]);
  });
});

const qualifyingRace: QualifyingRaceJson = {
  season: "2026",
  round: "12",
  raceName: "Belgian Grand Prix",
  Circuit: circuit,
  date: "2026-07-26",
  time: "13:00:00Z",
  QualifyingResults: [
    {
      position: "2",
      Driver: { driverId: "norris", givenName: "Lando", familyName: "Norris" },
      Constructor: { constructorId: "mclaren", name: "McLaren" },
    },
    {
      position: "1",
      Driver: {
        driverId: "leclerc",
        givenName: "Charles",
        familyName: "Leclerc",
      },
      Constructor: { constructorId: "ferrari", name: "Ferrari" },
    },
  ],
};

describe("normalizeQualifying", () => {
  it("sorts rows and exposes the pole driver", () => {
    const feed = normalizeQualifying(qualifyingRace);
    expect(feed.rows.map((row) => row.driverExternalId)).toEqual([
      "leclerc",
      "norris",
    ]);
    expect(feed.poleDriverExternalId).toBe("leclerc");
    expect(feed.fastestLapDataAvailable).toBe(false);
  });
});

const raceResult: RaceResultJson = {
  season: "2026",
  round: "12",
  raceName: "Belgian Grand Prix",
  Circuit: circuit,
  date: "2026-07-26",
  time: "13:00:00Z",
  Results: [
    {
      position: "1",
      Driver: {
        driverId: "leclerc",
        givenName: "Charles",
        familyName: "Leclerc",
      },
      Constructor: { constructorId: "ferrari", name: "Ferrari" },
      status: "Finished",
      laps: "44",
      FastestLap: { rank: "1", lap: "44" },
    },
    {
      position: "2",
      Driver: { driverId: "stroll", givenName: "Lance", familyName: "Stroll" },
      Constructor: { constructorId: "aston_martin", name: "Aston Martin" },
      status: "Retired",
      laps: "12",
    },
  ],
};

describe("normalizeRace", () => {
  it("keeps statuses and reports fastest-lap availability", () => {
    const feed = normalizeRace(raceResult);
    expect(feed.rows).toEqual([
      {
        driverExternalId: "leclerc",
        position: 1,
        status: "Finished",
        fastestLapRank: 1,
        lapsCompleted: 44,
      },
      {
        driverExternalId: "stroll",
        position: 2,
        status: "Retired",
        fastestLapRank: null,
        lapsCompleted: 12,
      },
    ]);
    expect(feed.fastestLapDataAvailable).toBe(true);
    expect(feed.poleDriverExternalId).toBeNull();
  });
});

const sprintResult: SprintRaceJson = {
  season: "2026",
  round: "12",
  raceName: "Belgian Grand Prix",
  Circuit: circuit,
  date: "2026-07-25",
  time: "10:00:00Z",
  SprintResults: [
    {
      position: "1",
      Driver: { driverId: "verstappen", givenName: "Max", familyName: "Verstappen" },
      Constructor: { constructorId: "red_bull", name: "Red Bull" },
      status: "Finished",
    },
  ],
};

describe("normalizeSprint", () => {
  it("never infers the shootout pole from the sprint winner", () => {
    const feed = normalizeSprint(sprintResult);
    expect(feed.poleDriverExternalId).toBeNull();
    expect(feed.rows).toHaveLength(1);
  });
});

describe("normalizeDrivers", () => {
  it("maps standings to teams, codes and numbers", () => {
    const drivers = normalizeDrivers(
      [
        {
          driverId: "leclerc",
          permanentNumber: "16",
          code: "LEC",
          givenName: "Charles",
          familyName: "Leclerc",
        },
        {
          driverId: "antonelli",
          givenName: "Andrea Kimi",
          familyName: "Antonelli",
        },
      ],
      [
        {
          driverExternalId: "leclerc",
          position: 1,
          constructorId: "ferrari",
          constructorName: "Ferrari",
        },
      ],
      [],
    );

    expect(drivers[0]).toMatchObject({
      externalId: "leclerc",
      code: "LEC",
      number: 16,
      fullName: "Charles Leclerc",
      teamName: "Ferrari",
      teamColorHex: "#E8002D",
      isActive: true,
    });
    expect(drivers[1]).toMatchObject({
      externalId: "antonelli",
      code: "ANT",
      number: null,
      teamName: "Indépendant",
    });
  });

  it("falls back to the previous season's standings for team names", () => {
    const drivers = normalizeDrivers(
      [
        {
          driverId: "hamilton",
          givenName: "Lewis",
          familyName: "Hamilton",
        },
      ],
      [],
      [
        {
          driverExternalId: "hamilton",
          position: 6,
          constructorId: "ferrari",
          constructorName: "Ferrari",
        },
      ],
    );

    expect(drivers[0]?.teamName).toBe("Ferrari");
  });

  it("uses the canonical id both for the row and the standings lookup", () => {
    const drivers = normalizeDrivers(
      [
        {
          driverId: "verstappen",
          code: "VER",
          givenName: "Max",
          familyName: "Verstappen",
        },
      ],
      [
        {
          driverExternalId: "max_verstappen",
          position: 1,
          constructorId: "red_bull",
          constructorName: "Red Bull",
        },
      ],
    );

    expect(drivers[0]).toMatchObject({
      externalId: "max_verstappen",
      code: "VER",
      fullName: "Max Verstappen",
      teamName: "Red Bull Racing",
      teamColorHex: "#3671C6",
    });
  });

  it("deactivates test/reserve drivers absent from the championship standings", () => {
    const [raceDriver, testDriver] = normalizeDrivers(
      [
        {
          driverId: "norris",
          code: "NOR",
          givenName: "Lando",
          familyName: "Norris",
        },
        {
          driverId: "ryo_hirakawa",
          code: "HIR",
          givenName: "Ryo",
          familyName: "Hirakawa",
        },
      ],
      [
        {
          driverExternalId: "norris",
          position: 2,
          constructorId: "mclaren",
          constructorName: "McLaren",
        },
      ],
    );

    expect(raceDriver?.isActive).toBe(true);
    expect(testDriver?.isActive).toBe(false);
  });

  it("keeps every driver active before the first championship race", () => {
    const drivers = normalizeDrivers(
      [
        {
          driverId: "norris",
          givenName: "Lando",
          familyName: "Norris",
        },
        {
          driverId: "ryo_hirakawa",
          givenName: "Ryo",
          familyName: "Hirakawa",
        },
      ],
      [],
    );

    expect(drivers.map((driver) => driver.isActive)).toEqual([true, true]);
  });
});
