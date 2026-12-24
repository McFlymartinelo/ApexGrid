import type { NormalizedResultRow } from "../../src/lib/classification";
import type { LiveSnapshot } from "../../src/lib/live/replay";
import type {
  GridRow,
  LapRow,
  OvertakeRow,
  PitRow,
  RaceControlRow,
  StintRow,
  TyreCompound,
  WeatherSample,
} from "../../src/lib/race-intelligence/types";
import type { StoredResultPayload } from "../../src/lib/results/types";

/**
 * Pure, seeded race simulator used by `demo:gp` and `demo:weekend`. The same seed and the
 * same entry list always produce the same weekend. No I/O here.
 */

export type SimDriver = {
  externalId: string;
  number: number;
};

export type Random = () => number;

/** mulberry32: small deterministic generator, good enough for a demo. */
export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Roughly bell-shaped noise in [-1, 1]. */
function noise(random: Random): number {
  return (random() + random() + random()) / 1.5 - 1;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

const BASE_LAP_SEC = 84;

export type TimedDriver = { driver: SimDriver; lapSec: number };

/** One-lap session: `drivers` is the expected order, fastest first. */
export function simulateTimedSession(
  drivers: readonly SimDriver[],
  random: Random,
): TimedDriver[] {
  return drivers
    .map((driver, index) => ({
      driver,
      lapSec: round3(BASE_LAP_SEC - 4 + index * 0.09 + noise(random) * 0.45),
    }))
    .sort((a, b) => a.lapSec - b.lapSec || a.driver.number - b.driver.number);
}

type Stint = { compound: TyreCompound; start: number; end: number };

type CarState = {
  driver: SimDriver;
  paceSec: number;
  stints: Stint[];
  retiresOnLap: number | null;
  elapsedSec: number;
  bestLapSec: number | null;
  lapsCompleted: number;
};

export type LapState = {
  lap: number;
  safetyCarOnTrack: boolean;
  /** Running cars first, in race order, then the retired ones. */
  cars: {
    driver: SimDriver;
    position: number | null;
    lapsCompleted: number;
    elapsedSec: number;
    lastLapSec: number;
    bestLapSec: number | null;
    retired: boolean;
    compound: TyreCompound;
    tyreAge: number;
  }[];
};

export type RaceSimulation = {
  type: "SPRINT" | "RACE";
  laps: LapState[];
  grid: GridRow[];
  lapRows: LapRow[];
  stints: StintRow[];
  pitStops: PitRow[];
  overtakes: OvertakeRow[];
  raceControl: RaceControlRow[];
  safetyCarDeployed: boolean;
  /** Finishing order, retired drivers excluded. */
  finishers: SimDriver[];
  retired: { driver: SimDriver; laps: number }[];
  fastestLap: SimDriver;
};

function stintAt(car: CarState, lap: number): Stint {
  return (
    car.stints.find((stint) => lap >= stint.start && lap <= stint.end) ??
    car.stints[car.stints.length - 1]!
  );
}

function buildStints(
  type: "SPRINT" | "RACE",
  totalLaps: number,
  random: Random,
): Stint[] {
  if (type === "SPRINT") {
    return [{ compound: "MEDIUM", start: 1, end: totalLaps }];
  }
  const stop = Math.round(totalLaps * (0.35 + random() * 0.25));
  const softStart = random() < 0.35;
  return [
    { compound: softStart ? "SOFT" : "MEDIUM", start: 1, end: stop },
    { compound: "HARD", start: stop + 1, end: totalLaps },
  ];
}

export function simulateRace(input: {
  type: "SPRINT" | "RACE";
  /** Starting grid, pole first. */
  grid: readonly TimedDriver[];
  /** Expected pace order, fastest first. */
  paceOrder: readonly SimDriver[];
  totalLaps: number;
  retirements: number;
  safetyCar: boolean;
  random: Random;
}): RaceSimulation {
  const { type, grid, totalLaps, random } = input;
  if (grid.length - input.retirements < 10) {
    throw new Error("Il faut au moins 10 pilotes à l'arrivée.");
  }

  const paceIndex = new Map(
    input.paceOrder.map((driver, index) => [driver.number, index]),
  );

  // Retirements hit anyone, including a favourite, on distinct laps.
  const retirementLaps = new Map<number, number>();
  while (retirementLaps.size < input.retirements) {
    const victim = grid[Math.floor(random() * grid.length)]!.driver.number;
    if (retirementLaps.has(victim)) continue;
    const lap =
      2 + Math.floor(((retirementLaps.size + random()) / input.retirements) * (totalLaps - 4));
    retirementLaps.set(victim, lap);
  }

  const cars: CarState[] = grid.map(({ driver }, index) => ({
    driver,
    paceSec:
      BASE_LAP_SEC +
      (paceIndex.get(driver.number) ?? index) * 0.06 +
      noise(random) * 0.3,
    stints: buildStints(type, totalLaps, random),
    retiresOnLap: retirementLaps.get(driver.number) ?? null,
    elapsedSec: index * 0.35,
    bestLapSec: null,
    lapsCompleted: 0,
  }));

  const safetyCarStart = input.safetyCar ? Math.round(totalLaps * 0.3) : null;
  const underSafetyCar = (lap: number) =>
    safetyCarStart !== null &&
    lap >= safetyCarStart &&
    lap < safetyCarStart + 4;

  const laps: LapState[] = [];
  const lapRows: LapRow[] = [];
  const pitStops: PitRow[] = [];
  const overtakes: OvertakeRow[] = [];
  const retired: RaceSimulation["retired"] = [];
  const retiredStates: LapState["cars"] = [];
  let running = [...cars];

  for (let lap = 1; lap <= totalLaps; lap += 1) {
    const safetyCarOnTrack = underSafetyCar(lap);
    const before = running.map((car) => car.driver.number);
    const lastLap = new Map<number, number>();

    for (const car of running) {
      const stint = stintAt(car, lap);
      const age = lap - stint.start + 1;
      const compoundOffset =
        stint.compound === "SOFT" ? -0.5 : stint.compound === "HARD" ? 0.3 : 0;
      const degradation = age * (stint.compound === "HARD" ? 0.02 : 0.045);
      const fuel = ((totalLaps - lap) / totalLaps) * 1.8;
      let lapSec =
        car.paceSec + compoundOffset + degradation + fuel + noise(random) * 0.35;
      if (lap === 1) lapSec += 5;
      if (safetyCarOnTrack) lapSec += 32;

      const pitsThisLap =
        lap < totalLaps && car.stints.some((item) => item.end === lap);
      if (pitsThisLap) {
        const stopDurationSec = round3(2.1 + random() * 1.4);
        // Pitting under the Safety Car costs roughly half the time.
        lapSec += (safetyCarOnTrack ? 9 : 18) + stopDurationSec;
        pitStops.push({
          driverNumber: car.driver.number,
          lap,
          laneDurationSec: round3(19 + stopDurationSec),
          stopDurationSec,
        });
      }

      lapSec = round3(lapSec);
      lastLap.set(car.driver.number, lapSec);
      car.elapsedSec += lapSec;
      car.lapsCompleted = lap;
      if (car.bestLapSec === null || lapSec < car.bestLapSec) {
        car.bestLapSec = lapSec;
      }
    }

    running.sort((a, b) => a.elapsedSec - b.elapsedSec);

    // The field bunches up behind the Safety Car.
    if (safetyCarOnTrack) {
      const leader = running[0]!;
      running.forEach((car, index) => {
        car.elapsedSec = Math.min(
          car.elapsedSec,
          leader.elapsedSec + index * 0.9,
        );
      });
    }

    const retiring = running.filter((car) => car.retiresOnLap === lap);
    running = running.filter((car) => car.retiresOnLap !== lap);

    running.forEach((car, index) => {
      const previousIndex = before.indexOf(car.driver.number);
      // Record one overtake per place gained on a car still running.
      for (const rival of running.slice(index + 1)) {
        if (before.indexOf(rival.driver.number) < previousIndex) {
          overtakes.push({
            overtakingDriverNumber: car.driver.number,
            overtakenDriverNumber: rival.driver.number,
            position: index + 1,
            date: null,
          });
        }
      }
      lapRows.push({
        driverExternalId: car.driver.externalId,
        lap,
        position: index + 1,
        timeSec: lastLap.get(car.driver.number)!,
      });
    });

    const toState = (car: CarState, position: number | null) => {
      const stint = stintAt(car, lap);
      return {
        driver: car.driver,
        position,
        lapsCompleted: car.lapsCompleted,
        elapsedSec: car.elapsedSec,
        lastLapSec: lastLap.get(car.driver.number)!,
        // A retired car must not hold the fastest lap: the bet needs a winner.
        bestLapSec: position === null ? null : car.bestLapSec,
        retired: position === null,
        compound: stint.compound,
        tyreAge: lap - stint.start + 1,
      };
    };

    for (const car of retiring) {
      retired.push({ driver: car.driver, laps: lap });
      retiredStates.push(toState(car, null));
    }

    laps.push({
      lap,
      safetyCarOnTrack,
      cars: [
        ...running.map((car, index) => toState(car, index + 1)),
        ...retiredStates,
      ],
    });
  }

  const retiredIds = new Set(retired.map((item) => item.driver.externalId));
  const lapsByRetired = new Map(
    retired.map((item) => [item.driver.number, item.laps]),
  );
  const fastest = [...running].sort(
    (a, b) =>
      a.bestLapSec! - b.bestLapSec! || a.driver.number - b.driver.number,
  )[0]!;

  const raceControl: RaceControlRow[] = [
    { category: "Flag", message: "GREEN LIGHT - PIT EXIT OPEN", flag: "GREEN", date: null },
    ...(input.safetyCar
      ? [
          {
            category: "SafetyCar",
            message: "SAFETY CAR DEPLOYED",
            flag: null,
            date: null,
          },
        ]
      : []),
    { category: "Flag", message: "CHEQUERED FLAG", flag: "CHEQUERED", date: null },
  ];

  return {
    type,
    laps,
    grid: grid.map((entry, index) => ({
      driverNumber: entry.driver.number,
      position: index + 1,
      lapDurationSec: entry.lapSec,
    })),
    // Same rule as the live state: retired cars keep positions, not lap times.
    lapRows: lapRows.map((row) =>
      retiredIds.has(row.driverExternalId) ? { ...row, timeSec: null } : row,
    ),
    stints: cars.flatMap((car) => {
      const lastLapDone = lapsByRetired.get(car.driver.number) ?? totalLaps;
      return car.stints
        .filter((stint) => stint.start <= lastLapDone)
        .map((stint, index) => ({
          driverNumber: car.driver.number,
          stintNumber: index + 1,
          lapStart: stint.start,
          lapEnd: Math.min(stint.end, lastLapDone),
          compound: stint.compound,
          tyreAgeAtStart: 0,
        }));
    }),
    pitStops,
    overtakes,
    raceControl,
    safetyCarDeployed: input.safetyCar,
    finishers: running.map((car) => car.driver),
    retired,
    fastestLap: fastest.driver,
  };
}

/**
 * Live snapshot at the end of a lap. `safetyCarDeployed` answers the Paddock
 * question ("was it deployed?"), so it stays true once the car has been out.
 */
export function toLiveSnapshot(
  race: RaceSimulation,
  lapNumber: number,
): LiveSnapshot {
  const state = race.laps[lapNumber - 1];
  if (!state) throw new Error(`Tour ${lapNumber} inexistant.`);
  const leader = state.cars[0]!;

  return {
    currentLap: lapNumber,
    totalLaps: race.laps.length,
    safetyCarDeployed: race.laps
      .slice(0, lapNumber)
      .some((lap) => lap.safetyCarOnTrack),
    drivers: state.cars.map((car, index) => {
      const gap = car.elapsedSec - leader.elapsedSec;
      const ahead = state.cars[index - 1];
      return {
        driverNumber: car.driver.number,
        position: car.position,
        lapsCompleted: car.lapsCompleted,
        bestLapSec: car.bestLapSec,
        retired: car.retired,
        gapToLeader: car.retired ? null : index === 0 ? "—" : `+${gap.toFixed(3)}`,
        interval: car.retired
          ? null
          : !ahead
            ? "—"
            : `+${(car.elapsedSec - ahead.elapsedSec).toFixed(3)}`,
        tyreCompound: car.retired ? null : car.compound,
        tyreAge: car.retired ? null : car.tyreAge,
        trackProgress: car.retired
          ? null
          : (1 - ((gap / car.lastLapSec) % 1)) % 1,
      };
    }),
  };
}

export function toRacePayload(
  race: RaceSimulation,
  poleDriverExternalId: string,
): StoredResultPayload {
  const totalLaps = race.laps.length;
  const rows: NormalizedResultRow[] = [
    ...race.finishers.map((driver, index) => ({
      driverExternalId: driver.externalId,
      position: index + 1,
      status: "Finished",
      fastestLapRank:
        race.type === "RACE" && driver.number === race.fastestLap.number
          ? 1
          : null,
      lapsCompleted: totalLaps,
    })),
    ...race.retired.map(({ driver, laps }) => ({
      driverExternalId: driver.externalId,
      position: null,
      status: "Retired",
      fastestLapRank: null,
      lapsCompleted: laps,
    })),
  ];

  return {
    sessionType: race.type,
    rows,
    poleDriverExternalId,
    fastestLapDataAvailable: race.type === "RACE",
    events:
      race.type === "RACE"
        ? { safetyCarDeployed: race.safetyCarDeployed, source: "MANUAL" }
        : null,
  };
}

export function toQualifyingPayload(
  order: readonly TimedDriver[],
  sessionType: "QUALIFYING" | "SPRINT_QUALIFYING" = "QUALIFYING",
): StoredResultPayload {
  return {
    sessionType,
    rows: order.map((entry, index) => ({
      driverExternalId: entry.driver.externalId,
      position: index + 1,
      status: "Finished",
      fastestLapRank: null,
      lapsCompleted: null,
    })),
    poleDriverExternalId: order[0]!.driver.externalId,
    fastestLapDataAvailable: false,
    events: null,
  };
}

/** Post-race time penalty: the winner drops behind the runner-up. */
export function penalizeWinner(
  payload: StoredResultPayload,
): StoredResultPayload {
  return {
    ...payload,
    rows: payload.rows
      .map((row) =>
        row.position === 1
          ? { ...row, position: 2 }
          : row.position === 2
            ? { ...row, position: 1 }
            : row,
      )
      .sort((a, b) => (a.position ?? 99) - (b.position ?? 99)),
  };
}

export function simulateWeather(random: Random): WeatherSample[] {
  return Array.from({ length: 12 }, (_, index) => ({
    date: null,
    airTempC: round3(24 + noise(random)),
    trackTempC: round3(38 - index * 0.4 + noise(random)),
    humidityPct: Math.round(48 + noise(random) * 4),
    rainfall: 0,
    windKph: round3(9 + noise(random) * 3),
  }));
}

/* -------------------------------------------------------------------------- */
/* Whole weekend                                                              */
/* -------------------------------------------------------------------------- */

const RACE_LAPS = 58;
const SPRINT_LAPS = 19;

/** FNV-1a: turns any text (a seed, a Grand Prix id) into a generator seed. */
function hashText(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  return hash >>> 0;
}

export type WeekendSimulation<T extends SimDriver = SimDriver> = {
  entrants: T[];
  practice: TimedDriver[];
  sprintQualifying: TimedDriver[];
  qualifying: TimedDriver[];
  sprint: RaceSimulation;
  race: RaceSimulation;
  payloads: {
    SPRINT_QUALIFYING: StoredResultPayload;
    QUALIFYING: StoredResultPayload;
    SPRINT: StoredResultPayload;
    /** Provisional race result, before the penalty. */
    RACE: StoredResultPayload;
    RACE_FINAL: StoredResultPayload;
  };
};

/**
 * Every session draws from its own generator, so separate commands can each
 * rebuild the same weekend from its seed. `entrants` is the expected order,
 * fastest first. `raceEvents` fixes the Paddock answers; otherwise they are
 * drawn too, so players cannot guess them.
 */
export function simulateWeekend<T extends SimDriver>(
  entrants: readonly T[],
  seed: string,
  raceEvents?: { retirements: number; safetyCar: boolean },
): WeekendSimulation<T> {
  const randomFor = (part: string) => createRandom(hashText(`${seed}:${part}`));
  const practice = simulateTimedSession(entrants, randomFor("practice"));
  const sprintQualifying = simulateTimedSession(
    entrants,
    randomFor("sprint-qualifying"),
  );
  const qualifying = simulateTimedSession(entrants, randomFor("qualifying"));
  const sprint = simulateRace({
    type: "SPRINT",
    grid: sprintQualifying,
    paceOrder: entrants,
    totalLaps: SPRINT_LAPS,
    retirements: 1,
    safetyCar: false,
    random: randomFor("sprint"),
  });
  const draw = randomFor("events");
  const events = raceEvents ?? {
    retirements: 1 + Math.floor(draw() * 5),
    safetyCar: draw() < 0.6,
  };
  const race = simulateRace({
    type: "RACE",
    grid: qualifying,
    paceOrder: entrants,
    totalLaps: RACE_LAPS,
    ...events,
    random: randomFor("race"),
  });
  const racePayload = toRacePayload(race, qualifying[0]!.driver.externalId);

  return {
    entrants: [...entrants],
    practice,
    sprintQualifying,
    qualifying,
    sprint,
    race,
    payloads: {
      SPRINT_QUALIFYING: toQualifyingPayload(
        sprintQualifying,
        "SPRINT_QUALIFYING",
      ),
      QUALIFYING: toQualifyingPayload(qualifying),
      SPRINT: toRacePayload(sprint, sprintQualifying[0]!.driver.externalId),
      RACE: racePayload,
      RACE_FINAL: penalizeWinner(racePayload),
    },
  };
}
