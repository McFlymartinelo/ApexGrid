import { z } from "zod";

const driverJsonSchema = z
  .object({
    driverId: z.string(),
    permanentNumber: z.string().optional(),
    code: z.string().optional(),
    givenName: z.string(),
    familyName: z.string(),
    nationality: z.string().optional(),
    /** Wikipedia page, used to resolve historical portraits. */
    url: z.string().optional(),
  })
  .passthrough();

const constructorJsonSchema = z
  .object({
    constructorId: z.string(),
    name: z.string(),
  })
  .passthrough();

const circuitJsonSchema = z
  .object({
    circuitId: z.string(),
    circuitName: z.string(),
    Location: z
      .object({
        country: z.string().optional(),
        locality: z.string().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const sessionTimeJsonSchema = z
  .object({
    date: z.string(),
    time: z.string().optional(),
  })
  .passthrough();

const baseRaceJsonSchema = z
  .object({
    season: z.string(),
    round: z.string(),
    raceName: z.string(),
    Circuit: circuitJsonSchema,
    date: z.string(),
    time: z.string().optional(),
  })
  .passthrough();

const calendarRaceJsonSchema = baseRaceJsonSchema
  .extend({
    FirstPractice: sessionTimeJsonSchema.optional(),
    SecondPractice: sessionTimeJsonSchema.optional(),
    ThirdPractice: sessionTimeJsonSchema.optional(),
    Qualifying: sessionTimeJsonSchema.optional(),
    Sprint: sessionTimeJsonSchema.optional(),
    SprintShootout: sessionTimeJsonSchema.optional(),
    SprintQualifying: sessionTimeJsonSchema.optional(),
  })
  .passthrough();

const qualifyingRaceJsonSchema = baseRaceJsonSchema
  .extend({
    QualifyingResults: z.array(
      z
        .object({
          position: z.string(),
          Driver: driverJsonSchema,
          Constructor: constructorJsonSchema,
        })
        .passthrough(),
    ),
  })
  .passthrough();

const sprintRaceJsonSchema = baseRaceJsonSchema
  .extend({
    SprintResults: z.array(
      z
        .object({
          position: z.string(),
          positionText: z.string().optional(),
          Driver: driverJsonSchema,
          Constructor: constructorJsonSchema,
          status: z.string(),
          laps: z.string().optional(),
          FastestLap: z
            .object({ lap: z.string().optional() })
            .passthrough()
            .optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

const resultRaceJsonSchema = baseRaceJsonSchema
  .extend({
    Results: z.array(
      z
        .object({
          position: z.string(),
          positionText: z.string().optional(),
          Driver: driverJsonSchema,
          Constructor: constructorJsonSchema,
          status: z.string(),
          laps: z.string().optional(),
          FastestLap: z
            .object({
              rank: z.string().optional(),
              lap: z.string().optional(),
            })
            .passthrough()
            .optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();

const circuitWinnerRaceJsonSchema = baseRaceJsonSchema
  .extend({
    Results: z
      .array(
        z
          .object({
            position: z.string().optional(),
            Driver: driverJsonSchema,
            Constructor: constructorJsonSchema,
          })
          .passthrough(),
      )
      .min(1),
  })
  .passthrough();

export const circuitWinnersResponseSchema = z
  .object({
    MRData: z
      .object({
        RaceTable: z
          .object({
            circuitId: z.string().optional(),
            Races: z.array(circuitWinnerRaceJsonSchema),
          })
          .passthrough(),
      })
      .passthrough(),
  })
  .passthrough();

export const racesResponseSchema = z
  .object({
    MRData: z
      .object({
        RaceTable: z.object({
          season: z.string(),
          Races: z.array(calendarRaceJsonSchema),
        }),
      })
      .passthrough(),
  })
  .passthrough();

export const driversResponseSchema = z
  .object({
    MRData: z
      .object({
        DriverTable: z.object({
          season: z.string().optional(),
          Drivers: z.array(driverJsonSchema),
        }),
      })
      .passthrough(),
  })
  .passthrough();

const driverStandingJsonSchema = z
  .object({
    position: z.string(),
    points: z.string().optional(),
    wins: z.string().optional(),
    Driver: driverJsonSchema,
    Constructors: z
      .array(
        z.object({
          constructorId: z.string(),
          name: z.string(),
        }),
      )
      .optional(),
  })
  .passthrough();

export const driverStandingsResponseSchema = z
  .object({
    MRData: z
      .object({
        StandingsTable: z.object({
          StandingsLists: z.array(
            z
              .object({
                season: z.string().optional(),
                round: z.string().optional(),
                DriverStandings: z.array(driverStandingJsonSchema),
              })
              .passthrough(),
          ),
        }),
      })
      .passthrough(),
  })
  .passthrough();

/** `/{season}/drivers/{driverId}/driverStandings.json` (career history). */
export const driverSeasonStandingsResponseSchema =
  driverStandingsResponseSchema;

/** `/drivers/{driverId}/seasons.json` — every season the driver raced in. */
export const driverSeasonsResponseSchema = z
  .object({
    MRData: z
      .object({
        SeasonTable: z
          .object({
            driverId: z.string().optional(),
            Seasons: z.array(
              z.object({ season: z.string() }).passthrough(),
            ),
          })
          .passthrough(),
      })
      .passthrough(),
  })
  .passthrough();

/** `/constructors/{constructorId}/seasons.json` — every season of a team. */
export const constructorSeasonsResponseSchema = z
  .object({
    MRData: z
      .object({
        SeasonTable: z
          .object({
            constructorId: z.string().optional(),
            Seasons: z.array(
              z.object({ season: z.string() }).passthrough(),
            ),
          })
          .passthrough(),
      })
      .passthrough(),
  })
  .passthrough();

const constructorStandingJsonSchema = z
  .object({
    position: z.string(),
    points: z.string().optional(),
    wins: z.string().optional(),
    Constructor: z
      .object({
        constructorId: z.string(),
        name: z.string(),
      })
      .passthrough(),
  })
  .passthrough();

export const constructorStandingsResponseSchema = z
  .object({
    MRData: z
      .object({
        StandingsTable: z.object({
          StandingsLists: z.array(
            z
              .object({
                season: z.string().optional(),
                round: z.string().optional(),
                ConstructorStandings: z.array(constructorStandingJsonSchema),
              })
              .passthrough(),
          ),
        }),
      })
      .passthrough(),
  })
  .passthrough();

/** `/{season}/constructors/{constructorId}/constructorStandings.json`. */
export const constructorSeasonStandingsResponseSchema =
  constructorStandingsResponseSchema;

/**
 * Historical driver standings can contain non-classified entries with only
 * `positionText: "-"` (mid-season substitutes). `position` is optional here so
 * a season summary never rejects an otherwise valid payload.
 */
const seasonDriverStandingJsonSchema = z
  .object({
    position: z.string().optional(),
    points: z.string().optional(),
    wins: z.string().optional(),
    Driver: driverJsonSchema,
    Constructors: z
      .array(
        z.object({
          constructorId: z.string(),
          name: z.string(),
        }),
      )
      .optional(),
  })
  .passthrough();

export const seasonDriverStandingsResponseSchema = z
  .object({
    MRData: z
      .object({
        StandingsTable: z.object({
          StandingsLists: z.array(
            z
              .object({
                season: z.string().optional(),
                round: z.string().optional(),
                DriverStandings: z.array(seasonDriverStandingJsonSchema),
              })
              .passthrough(),
          ),
        }),
      })
      .passthrough(),
  })
  .passthrough();

/**
 * Same relaxation for the constructors: early seasons list non-classified
 * entrants (`positionText: "-"`) next to the ranked teams.
 */
const seasonConstructorStandingJsonSchema = z
  .object({
    position: z.string().optional(),
    points: z.string().optional(),
    wins: z.string().optional(),
    Constructor: z
      .object({
        constructorId: z.string(),
        name: z.string(),
      })
      .passthrough(),
  })
  .passthrough();

export const seasonConstructorStandingsResponseSchema = z
  .object({
    MRData: z
      .object({
        StandingsTable: z.object({
          StandingsLists: z.array(
            z
              .object({
                season: z.string().optional(),
                round: z.string().optional(),
                ConstructorStandings: z.array(
                  seasonConstructorStandingJsonSchema,
                ),
              })
              .passthrough(),
          ),
        }),
      })
      .passthrough(),
  })
  .passthrough();

export const qualifyingResponseSchema = z
  .object({
    MRData: z
      .object({
        RaceTable: z.object({
          Races: z.array(qualifyingRaceJsonSchema),
        }),
      })
      .passthrough(),
  })
  .passthrough();

export const sprintResponseSchema = z
  .object({
    MRData: z
      .object({
        RaceTable: z.object({
          Races: z.array(sprintRaceJsonSchema),
        }),
      })
      .passthrough(),
  })
  .passthrough();

export const resultsResponseSchema = z
  .object({
    MRData: z
      .object({
        RaceTable: z.object({
          Races: z.array(resultRaceJsonSchema),
        }),
      })
      .passthrough(),
  })
  .passthrough();

export type CalendarRaceJson = z.infer<typeof calendarRaceJsonSchema>;
export type QualifyingRaceJson = z.infer<typeof qualifyingRaceJsonSchema>;
export type SprintRaceJson = z.infer<typeof sprintRaceJsonSchema>;
export type RaceResultJson = z.infer<typeof resultRaceJsonSchema>;
export type CircuitWinnerRaceJson = z.infer<
  typeof circuitWinnerRaceJsonSchema
>;
export type DriverJson = z.infer<typeof driverJsonSchema>;
export type DriverStandingJson = z.infer<typeof driverStandingJsonSchema>;
export type ConstructorStandingJson = z.infer<
  typeof constructorStandingJsonSchema
>;
