import type {
  CircuitBriefingView,
  ClassificationRow,
  DriverMeta,
  DriverNumberMap,
  DriverStintsView,
  FastestLapView,
  GridDeltaView,
  GridRow,
  LapRow,
  OvertakeRow,
  PitRow,
  PitSummaryView,
  RaceControlRow,
  RaceControlSummary,
  SessionAnalysisView,
  StintRow,
  TyreCompound,
  WeatherSample,
  WeatherSummary,
} from "./types";

/** V3 — pure aggregation helpers. No I/O, no database, no network. */

const COMPOUND_ORDER: readonly TyreCompound[] = [
  "SOFT",
  "MEDIUM",
  "HARD",
  "INTERMEDIATE",
  "WET",
];

export function normalizeCompound(value: string | null | undefined): TyreCompound | null {
  if (!value) return null;
  const upper = value.trim().toUpperCase();
  if (upper === "INTER" || upper === "INTERMEDIATE") return "INTERMEDIATE";
  if (
    upper === "SOFT" ||
    upper === "MEDIUM" ||
    upper === "HARD" ||
    upper === "WET"
  ) {
    return upper;
  }
  return null;
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, value) => acc + value, 0);
  return sum / values.length;
}

function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function fallbackMeta(driverNumber: number): DriverMeta {
  return {
    externalId: `openf1:${driverNumber}`,
    code: `#${driverNumber}`,
    teamName: "—",
    teamColorHex: "#94A3B8",
  };
}

export function summarizeWeather(
  samples: readonly WeatherSample[],
): WeatherSummary | null {
  if (samples.length === 0) return null;

  const air = samples
    .map((sample) => sample.airTempC)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const track = samples
    .map((sample) => sample.trackTempC)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const humidity = samples
    .map((sample) => sample.humidityPct)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const wind = samples
    .map((sample) => sample.windKph)
    .filter((value): value is number => value !== null && Number.isFinite(value));
  const rainfall = samples
    .map((sample) => sample.rainfall)
    .filter((value): value is number => value !== null && Number.isFinite(value));

  if (
    air.length === 0 &&
    track.length === 0 &&
    humidity.length === 0 &&
    wind.length === 0 &&
    rainfall.length === 0
  ) {
    return null;
  }

  return {
    samples: samples.length,
    airTempC: air.length > 0 ? round((average(air) ?? 0), 1) : null,
    trackTempC: track.length > 0 ? round((average(track) ?? 0), 1) : null,
    humidityPct:
      humidity.length > 0 ? Math.round(average(humidity) ?? 0) : null,
    rainfallPct:
      rainfall.length > 0
        ? Math.round(
            (rainfall.filter((value) => value > 0).length * 100) /
              rainfall.length,
          )
        : null,
    windKph: wind.length > 0 ? round((average(wind) ?? 0), 1) : null,
  };
}

export function summarizeStints(
  rows: readonly StintRow[],
  drivers: DriverNumberMap,
): DriverStintsView[] {
  const byDriver = new Map<number, StintRow[]>();
  for (const row of rows) {
    const list = byDriver.get(row.driverNumber) ?? [];
    list.push(row);
    byDriver.set(row.driverNumber, list);
  }

  const views: DriverStintsView[] = [];
  for (const [driverNumber, list] of byDriver) {
    const meta = drivers.get(driverNumber) ?? fallbackMeta(driverNumber);
    const segments = [...list]
      .sort((a, b) => a.stintNumber - b.stintNumber)
      .map((row) => ({
        stintNumber: row.stintNumber,
        compound: row.compound,
        startLap: row.lapStart,
        endLap: row.lapEnd,
        laps: Math.max(0, row.lapEnd - row.lapStart + 1),
      }));
    views.push({
      driverNumber,
      externalId: meta.externalId.startsWith("openf1:")
        ? null
        : meta.externalId,
      code: meta.code,
      teamName: meta.teamName,
      teamColorHex: meta.teamColorHex,
      segments,
      totalLaps: segments.reduce((sum, segment) => sum + segment.laps, 0),
      finishPosition: null,
    });
  }

  return views.sort(
    (a, b) => b.totalLaps - a.totalLaps || a.code.localeCompare(b.code),
  );
}

export function summarizePitStops(
  rows: readonly PitRow[],
  drivers: DriverNumberMap,
): PitSummaryView | null {
  if (rows.length === 0) return null;

  const byDriver = rows.map((row) => {
    const meta = drivers.get(row.driverNumber) ?? fallbackMeta(row.driverNumber);
    return {
      driverNumber: row.driverNumber,
      externalId: meta.externalId.startsWith("openf1:")
        ? null
        : meta.externalId,
      code: meta.code,
      teamName: meta.teamName,
      teamColorHex: meta.teamColorHex,
      lap: row.lap,
      durationSec: row.stopDurationSec ?? row.laneDurationSec,
      finishPosition: null,
    };
  });

  const durations = byDriver
    .map((stop) => stop.durationSec)
    .filter((value): value is number => value !== null && Number.isFinite(value));

  return {
    stops: byDriver.length,
    bestSec: durations.length > 0 ? Math.min(...durations) : null,
    averageSec: durations.length > 0 ? (average(durations) ?? null) : null,
    byDriver: byDriver.sort(
      (a, b) => a.lap - b.lap || a.code.localeCompare(b.code),
    ),
  };
}

export function computeFastestLap(
  laps: readonly LapRow[],
  driversByExternal: ReadonlyMap<string, DriverMeta>,
): FastestLapView | null {
  let best: LapRow | null = null;
  for (const lap of laps) {
    if (lap.timeSec === null || !Number.isFinite(lap.timeSec)) continue;
    // Guard against truncated or malformed times (a lap is never < 20 s).
    if (lap.timeSec < 20) continue;
    if (!best || lap.timeSec < (best.timeSec ?? Number.MAX_SAFE_INTEGER)) {
      best = lap;
    }
  }
  if (!best || best.timeSec === null) return null;

  const meta = driversByExternal.get(best.driverExternalId);
  return {
    driverExternalId: best.driverExternalId,
    code: meta?.code ?? best.driverExternalId,
    teamColorHex: meta?.teamColorHex ?? "#94A3B8",
    lap: best.lap,
    timeSec: best.timeSec,
  };
}

export function computeGridDelta(
  grid: readonly GridRow[],
  classification: readonly ClassificationRow[],
  drivers: DriverNumberMap,
): GridDeltaView[] {
  const finishByExternal = new Map(
    classification.map((row) => [row.driverExternalId, row.position]),
  );

  return grid
    .map((row) => {
      const meta = drivers.get(row.driverNumber) ?? fallbackMeta(row.driverNumber);
      const finish = finishByExternal.get(meta.externalId) ?? null;
      return {
        driverExternalId: meta.externalId,
        code: meta.code,
        teamColorHex: meta.teamColorHex,
        grid: row.position,
        finish,
        delta: finish === null ? null : row.position - finish,
      };
    })
    .sort((a, b) => a.grid - b.grid);
}

export function countRaceControl(
  rows: readonly RaceControlRow[],
): RaceControlSummary | null {
  if (rows.length === 0) return null;

  let safetyCars = 0;
  let vsc = 0;
  let redFlags = 0;

  for (const row of rows) {
    const text = `${row.category ?? ""} ${row.message ?? ""} ${row.flag ?? ""}`
      .toUpperCase()
      .trim();
    if (text.includes("VIRTUAL") || text.includes("VSC")) {
      vsc += 1;
      continue;
    }
    if (text.includes("RED FLAG")) {
      redFlags += 1;
      continue;
    }
    if (text.includes("SAFETY CAR")) {
      safetyCars += 1;
    }
  }

  return {
    messages: rows.length,
    safetyCars,
    vsc,
    redFlags,
  };
}

export type CircuitBriefingEdition = {
  weather: readonly WeatherSample[];
  stints: readonly StintRow[];
  pit: readonly PitRow[];
  overtakes: readonly OvertakeRow[];
};

export function buildCircuitBriefing(input: {
  editions: readonly CircuitBriefingEdition[];
  updatedAtUtc?: string | null;
}): CircuitBriefingView {
  const editions = input.editions;
  const weatherSamples = editions.flatMap((edition) => edition.weather);
  const stints = editions.flatMap((edition) => edition.stints);
  const pit = editions.flatMap((edition) => edition.pit);
  const overtakes = editions.flatMap((edition) => edition.overtakes);

  const compoundStats = new Map<
    TyreCompound,
    { laps: number; count: number; drivers: Set<number> }
  >();
  for (const stint of stints) {
    const stats = compoundStats.get(stint.compound) ?? {
      laps: 0,
      count: 0,
      drivers: new Set<number>(),
    };
    stats.laps += Math.max(0, stint.lapEnd - stint.lapStart + 1);
    stats.count += 1;
    stats.drivers.add(stint.driverNumber);
    compoundStats.set(stint.compound, stats);
  }

  const totalStints = stints.length;
  const tyres = COMPOUND_ORDER.flatMap((compound) => {
    const stats = compoundStats.get(compound);
    if (!stats || stats.count === 0) return [];
    return [
      {
        compound,
        avgLaps: round(stats.laps / stats.count, 1),
        sharePct:
          totalStints > 0
            ? Math.round((stats.count * 100) / totalStints)
            : 0,
      },
    ];
  });

  const driversWithStints = new Set(stints.map((stint) => stint.driverNumber));

  // Average stops per driver *per edition*, not across the whole sample
  // (otherwise a 3-edition briefing reports ~3 stops per driver).
  const stopsPerDriverPerEdition = editions
    .map((edition) => {
      const editionDrivers = new Set(
        edition.stints.map((stint) => stint.driverNumber),
      );
      return editionDrivers.size > 0
        ? edition.pit.length / editionDrivers.size
        : null;
    })
    .filter((value): value is number => value !== null);

  return {
    editions: editions.length,
    weather: summarizeWeather(weatherSamples),
    tyres,
    overtakesPerRace:
      editions.length > 0
        ? round(overtakes.length / editions.length, 1)
        : null,
    pitStopsPerDriver:
      stopsPerDriverPerEdition.length > 0
        ? round(average(stopsPerDriverPerEdition) ?? 0, 1)
        : driversWithStints.size > 0
          ? round(pit.length / driversWithStints.size, 1)
          : null,
    sampleRaces: editions.length,
    updatedAtUtc: input.updatedAtUtc ?? new Date().toISOString(),
  };
}

export function buildSessionAnalysis(input: {
  weather: readonly WeatherSample[];
  stints: readonly StintRow[];
  pit: readonly PitRow[];
  laps: readonly LapRow[];
  grid: readonly GridRow[];
  classification: readonly ClassificationRow[];
  raceControl: readonly RaceControlRow[];
  overtakes: readonly OvertakeRow[];
  driversByNumber: DriverNumberMap;
  driversByExternal: ReadonlyMap<string, DriverMeta>;
}): SessionAnalysisView {
  const finishByExternal = new Map(
    input.classification.map((row) => [row.driverExternalId, row.position]),
  );
  const byFinish = (
    a: { finishPosition: number | null },
    b: { finishPosition: number | null },
  ) =>
    (a.finishPosition ?? Number.MAX_SAFE_INTEGER) -
    (b.finishPosition ?? Number.MAX_SAFE_INTEGER);

  const stints = summarizeStints(input.stints, input.driversByNumber)
    .map((driver) => ({
      ...driver,
      finishPosition: driver.externalId
        ? (finishByExternal.get(driver.externalId) ?? null)
        : null,
    }))
    .sort((a, b) => byFinish(a, b) || a.code.localeCompare(b.code));

  const pitBase = summarizePitStops(input.pit, input.driversByNumber);
  const pit = pitBase
    ? {
        ...pitBase,
        byDriver: pitBase.byDriver
          .map((stop) => ({
            ...stop,
            finishPosition: stop.externalId
              ? (finishByExternal.get(stop.externalId) ?? null)
              : null,
          }))
          .sort((a, b) => byFinish(a, b) || a.lap - b.lap),
      }
    : null;

  return {
    weather: summarizeWeather(input.weather),
    fastestLap: computeFastestLap(input.laps, input.driversByExternal),
    stints,
    pit,
    gridDelta: computeGridDelta(
      input.grid,
      input.classification,
      input.driversByNumber,
    ),
    raceControl: countRaceControl(input.raceControl),
    overtakes: input.overtakes.length > 0 ? input.overtakes.length : null,
    samples: {
      stints: input.stints.length,
      pit: input.pit.length,
      laps: input.laps.length,
    },
  };
}
