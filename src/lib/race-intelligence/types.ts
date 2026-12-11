/**
 * V3 — Race Intelligence normalised types.
 *
 * Everything stored in `session_data_blocks` is validated before it reaches
 * these shapes. The UI never sees a raw OpenF1/Jolpica payload.
 */

export type TyreCompound =
  | "SOFT"
  | "MEDIUM"
  | "HARD"
  | "INTERMEDIATE"
  | "WET";

export type DriverMeta = {
  externalId: string;
  code: string;
  teamName: string;
  teamColorHex: string;
};

/** Keyed by OpenF1 `driver_number`. */
export type DriverNumberMap = ReadonlyMap<number, DriverMeta>;

export type WeatherSample = {
  date: string | null;
  airTempC: number | null;
  trackTempC: number | null;
  humidityPct: number | null;
  rainfall: number | null;
  windKph: number | null;
};

export type WeatherSummary = {
  samples: number;
  airTempC: number | null;
  trackTempC: number | null;
  humidityPct: number | null;
  rainfallPct: number | null;
  windKph: number | null;
};

export type StintRow = {
  driverNumber: number;
  stintNumber: number;
  lapStart: number;
  lapEnd: number;
  compound: TyreCompound;
  tyreAgeAtStart: number | null;
};

export type StintSegment = {
  stintNumber: number;
  compound: TyreCompound;
  startLap: number;
  endLap: number;
  laps: number;
};

export type DriverStintsView = {
  driverNumber: number;
  externalId: string | null;
  code: string;
  teamName: string;
  teamColorHex: string;
  segments: StintSegment[];
  totalLaps: number;
  /** Official finishing position, null when unclassified. */
  finishPosition: number | null;
};

export type PitRow = {
  driverNumber: number;
  lap: number;
  laneDurationSec: number | null;
  stopDurationSec: number | null;
};

export type PitStopView = {
  driverNumber: number;
  externalId: string | null;
  code: string;
  teamName: string;
  teamColorHex: string;
  lap: number;
  durationSec: number | null;
  /** Official finishing position, null when unclassified. */
  finishPosition: number | null;
};

export type PitSummaryView = {
  stops: number;
  bestSec: number | null;
  averageSec: number | null;
  byDriver: PitStopView[];
};

export type LapRow = {
  driverExternalId: string;
  lap: number;
  position: number | null;
  timeSec: number | null;
};

export type JolpicaPitStopRow = {
  driverExternalId: string;
  lap: number;
  durationSec: number | null;
};

export type FastestLapView = {
  driverExternalId: string;
  code: string;
  teamColorHex: string;
  lap: number;
  timeSec: number;
};

export type GridRow = {
  driverNumber: number;
  position: number;
  lapDurationSec: number | null;
};

export type ClassificationRow = {
  driverExternalId: string;
  position: number | null;
};

export type GridDeltaView = {
  driverExternalId: string;
  code: string;
  teamColorHex: string;
  grid: number;
  finish: number | null;
  /** Positive = places gained. */
  delta: number | null;
};

export type RaceControlRow = {
  category: string | null;
  message: string | null;
  flag: string | null;
  date: string | null;
};

export type RaceControlSummary = {
  messages: number;
  safetyCars: number;
  vsc: number;
  redFlags: number;
};

export type OvertakeRow = {
  overtakingDriverNumber: number;
  overtakenDriverNumber: number;
  position: number;
  date: string | null;
};

export type IntervalRow = {
  driverNumber: number;
  gapToLeader: string | null;
  interval: string | null;
  date: string | null;
};

export type LocationRow = {
  driverNumber: number;
  x: number;
  y: number;
  z: number;
  date: string | null;
};

export type CircuitBriefingView = {
  editions: number;
  weather: WeatherSummary | null;
  tyres: {
    compound: TyreCompound;
    avgLaps: number;
    sharePct: number;
  }[];
  overtakesPerRace: number | null;
  pitStopsPerDriver: number | null;
  sampleRaces: number;
  updatedAtUtc: string | null;
};

export type SessionAnalysisView = {
  weather: WeatherSummary | null;
  fastestLap: FastestLapView | null;
  stints: DriverStintsView[];
  pit: PitSummaryView | null;
  gridDelta: GridDeltaView[];
  raceControl: RaceControlSummary | null;
  overtakes: number | null;
  /** Raw count of fetched rows, useful for a discreet "source" line. */
  samples: {
    stints: number;
    pit: number;
    laps: number;
  };
};

export type EnrichmentBlockSource = "JOLPICA" | "OPENF1" | "DERIVED";
export type EnrichmentBlockStatus = "OK" | "PARTIAL" | "FAILED";
