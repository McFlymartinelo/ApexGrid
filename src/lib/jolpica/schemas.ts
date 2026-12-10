import { z } from "zod";

const driverJsonSchema = z
  .object({
    driverId: z.string(),
    permanentNumber: z.string().optional(),
    code: z.string().optional(),
    givenName: z.string(),
    familyName: z.string(),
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
            z.object({
              DriverStandings: z.array(driverStandingJsonSchema),
            }),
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
export type DriverJson = z.infer<typeof driverJsonSchema>;
export type DriverStandingJson = z.infer<typeof driverStandingJsonSchema>;
