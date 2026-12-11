import { z } from "zod";

/** V3 — Zod schemas for the OpenF1/Jolpica payloads we persist. */

const nullableNumber = z.number().nullish();

export const openF1WeatherSchema = z.array(
  z.object({
    date: z.string().nullish(),
    air_temperature: nullableNumber,
    track_temperature: nullableNumber,
    humidity: nullableNumber,
    rainfall: nullableNumber,
    wind_speed: nullableNumber,
  }),
);

export const openF1StintsSchema = z.array(
  z.object({
    driver_number: z.number().int().positive(),
    stint_number: z.number().int().positive(),
    lap_start: z.number().int().nonnegative(),
    lap_end: z.number().int().nonnegative(),
    compound: z.string().nullish(),
    tyre_age_at_start: z.number().int().nullish(),
  }),
);

export const openF1PitSchema = z.array(
  z.object({
    driver_number: z.number().int().positive(),
    lap_number: z.number().int().positive(),
    lane_duration: nullableNumber,
    stop_duration: nullableNumber,
    date: z.string().nullish(),
  }),
);

export const openF1StartingGridSchema = z.array(
  z.object({
    driver_number: z.number().int().positive(),
    position: z.number().int().positive(),
    lap_duration: nullableNumber,
  }),
);

export const openF1RaceControlSchema = z.array(
  z.object({
    category: z.string().nullish(),
    message: z.string().nullish(),
    flag: z.string().nullish(),
    date: z.string().nullish(),
  }),
);

export const openF1IntervalsSchema = z.array(
  z.object({
    driver_number: z.number().int().positive(),
    gap_to_leader: z.union([z.number(), z.string()]).nullish(),
    interval: z.union([z.number(), z.string()]).nullish(),
    date: z.string().nullish(),
  }),
);

export const openF1OvertakesSchema = z.array(
  z.object({
    overtaking_driver_number: z.number().int().positive(),
    overtaken_driver_number: z.number().int().positive(),
    position: z.number().int().positive(),
    date: z.string().nullish(),
  }),
);

export const openF1LocationSchema = z.array(
  z.object({
    driver_number: z.number().int().positive(),
    x: z.number(),
    y: z.number(),
    z: z.number(),
    date: z.string().nullish(),
  }),
);

export const openF1SessionsSchema = z.array(
  z.object({
    session_key: z.number().int(),
    session_name: z.string(),
    session_type: z.string().nullish(),
    date_start: z.string(),
  }),
);

const jolpicaLapTimingSchema = z.object({
  driverId: z.string(),
  position: z.string().nullish(),
  time: z.string().nullish(),
});

const jolpicaLapTableSchema = z.object({
  Races: z.array(
    z.object({
      Laps: z.array(
        z.object({
          number: z.string(),
          Timings: z.array(jolpicaLapTimingSchema),
        }),
      ),
    }),
  ),
});

/**
 * Jolpica is inconsistent on `/laps.json`: most responses use `LapTable`, but
 * a paginated call can return the same payload under `RaceTable`. Accept both.
 */
export const jolpicaLapsSchema = z.object({
  MRData: z.object({
    limit: z.string(),
    offset: z.string(),
    total: z.string(),
    LapTable: jolpicaLapTableSchema.optional(),
    RaceTable: jolpicaLapTableSchema.optional(),
  }),
});

const jolpicaPitStopTableSchema = z.object({
  Races: z.array(
    z.object({
      PitStops: z.array(
        z.object({
          driverId: z.string(),
          lap: z.string(),
          stop: z.string().nullish(),
          duration: z.string().nullish(),
        }),
      ),
    }),
  ),
});

export const jolpicaPitStopsSchema = z.object({
  MRData: z.object({
    limit: z.string(),
    offset: z.string(),
    total: z.string(),
    PitStopTable: jolpicaPitStopTableSchema.optional(),
    RaceTable: jolpicaPitStopTableSchema.optional(),
  }),
});

const tyreCompoundSchema = z.enum([
  "SOFT",
  "MEDIUM",
  "HARD",
  "INTERMEDIATE",
  "WET",
]);

export const weatherSamplesPayloadSchema = z.array(
  z.object({
    date: z.string().nullable(),
    airTempC: z.number().nullable(),
    trackTempC: z.number().nullable(),
    humidityPct: z.number().nullable(),
    rainfall: z.number().nullable(),
    windKph: z.number().nullable(),
  }),
);

export const stintRowsPayloadSchema = z.array(
  z.object({
    driverNumber: z.number().int().positive(),
    stintNumber: z.number().int().positive(),
    lapStart: z.number().int().nonnegative(),
    lapEnd: z.number().int().nonnegative(),
    compound: tyreCompoundSchema,
    tyreAgeAtStart: z.number().int().nullable(),
  }),
);

export const pitRowsPayloadSchema = z.array(
  z.object({
    driverNumber: z.number().int().positive(),
    lap: z.number().int().positive(),
    laneDurationSec: z.number().nullable(),
    stopDurationSec: z.number().nullable(),
  }),
);

export const lapRowsPayloadSchema = z.array(
  z.object({
    driverExternalId: z.string(),
    lap: z.number().int().positive(),
    position: z.number().int().positive().nullable(),
    timeSec: z.number().positive().nullable(),
  }),
);

export const gridRowsPayloadSchema = z.array(
  z.object({
    driverNumber: z.number().int().positive(),
    position: z.number().int().positive(),
    lapDurationSec: z.number().nullable(),
  }),
);

export const raceControlRowsPayloadSchema = z.array(
  z.object({
    category: z.string().nullable(),
    message: z.string().nullable(),
    flag: z.string().nullable(),
    date: z.string().nullable(),
  }),
);

export const overtakeRowsPayloadSchema = z.array(
  z.object({
    overtakingDriverNumber: z.number().int().positive(),
    overtakenDriverNumber: z.number().int().positive(),
    position: z.number().int().positive(),
    date: z.string().nullable(),
  }),
);

export const circuitBriefingPayloadSchema = z.object({
  editions: z.number().int().nonnegative(),
  weather: z
    .object({
      samples: z.number().int().nonnegative(),
      airTempC: z.number().nullable(),
      trackTempC: z.number().nullable(),
      humidityPct: z.number().nullable(),
      rainfallPct: z.number().nullable(),
      windKph: z.number().nullable(),
    })
    .nullable(),
  tyres: z.array(
    z.object({
      compound: tyreCompoundSchema,
      avgLaps: z.number(),
      sharePct: z.number(),
    }),
  ),
  overtakesPerRace: z.number().nullable(),
  pitStopsPerDriver: z.number().nullable(),
  sampleRaces: z.number().int().nonnegative(),
  updatedAtUtc: z.string().nullable(),
});
