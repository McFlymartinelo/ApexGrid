import { requiredPositionBets, type SessionType } from "./domain";
import { driverCar, type DriverCar } from "./driver-car";
import type { DraftPicks } from "./grid-picks";
import type { ScoreBreakdownLine } from "./scoring";
import type {
  SessionScoreView,
  WeekendDriver,
  WeekendOfficialResultView,
} from "./weekend-types";

export type ArrivalSlot = {
  position: number;
  predictedName: string | null;
  finisherName: string | null;
  /** Points won thanks to the driver who finished here. */
  points: number;
  exact: boolean;
  /** Place given to that driver in the prediction. */
  predictedPosition: number | null;
};

export type ArrivalCar = {
  driverExternalId: string;
  driver: DriverCar;
  /** Index of the predicted slot, null for a driver who was not predicted. */
  from: number | null;
  /** Index of the finishing slot, null outside of the grid. */
  to: number | null;
};

export type GridArrival = {
  slots: ArrivalSlot[];
  cars: ArrivalCar[];
  /** Points of the places shown on the grid. */
  placePoints: number;
  /** Everything else: bonus bets, Paddock, jokers and streak. */
  extraPoints: number;
  total: number;
  exactCount: number;
};

/** True for the P1–P10 lines, false for bonus bets and Paddock. */
export function isPlaceLine(line: ScoreBreakdownLine): boolean {
  return /^p\d+$/.test(line.bet);
}

/** Driver at each official place, best first; null when it is unknown. */
export function finishersByPlace(
  result: WeekendOfficialResultView,
  count: number,
): (WeekendDriver | null)[] {
  return Array.from({ length: count }, (_, index) => {
    const position = index + 1;
    return (
      result.classification.find((entry) => entry.position === position)
        ?.driver ??
      result.podium.find((entry) => entry.position === position)?.driver ??
      null
    );
  });
}

/** From the predicted grid to the official one, or null without a full score. */
export function buildGridArrival({
  sessionType,
  picks,
  score,
  result,
  drivers,
  seasonYear,
}: {
  sessionType: SessionType;
  picks: DraftPicks | null;
  score: SessionScoreView | null;
  result: WeekendOfficialResultView | null;
  drivers: readonly WeekendDriver[];
  seasonYear: number;
}): GridArrival | null {
  if (!picks || !score?.complete || !result) return null;

  const bets = requiredPositionBets(sessionType);
  const byExternal = new Map(
    drivers.map((driver) => [driver.externalId, driver]),
  );
  const placeLines = score.lines.filter(isPlaceLine);
  // The scored driver wins over the stored pick: a late swap changes it.
  const predicted = bets.map((bet) => {
    const line = placeLines.find((entry) => entry.bet === bet);
    const id = line?.driverExternalId ?? picks[bet];
    return id ? (byExternal.get(id) ?? null) : null;
  });
  const finishers = finishersByPlace(result, bets.length);
  if (predicted.every((driver) => driver === null)) return null;
  if (finishers.every((driver) => driver === null)) return null;

  const indexIn = (
    list: readonly (WeekendDriver | null)[],
    driver: WeekendDriver,
  ): number | null => {
    const index = list.findIndex(
      (entry) => entry?.externalId === driver.externalId,
    );
    return index < 0 ? null : index;
  };
  const name = (driver: WeekendDriver | null) =>
    driver ? driverCar(driver, drivers, seasonYear).name : null;

  const slots = bets.map((_, index): ArrivalSlot => {
    const finisher = finishers[index] ?? null;
    const line = finisher
      ? placeLines.find(
          (entry) => entry.driverExternalId === finisher.externalId,
        )
      : undefined;
    const from = finisher ? indexIn(predicted, finisher) : null;
    return {
      position: index + 1,
      predictedName: name(predicted[index] ?? null),
      finisherName: name(finisher),
      points: line?.points ?? 0,
      exact: line?.outcome === "EXACT_POSITION",
      predictedPosition: from === null ? null : from + 1,
    };
  });

  const onTrack = new Map<string, WeekendDriver>();
  for (const driver of [...predicted, ...finishers]) {
    if (driver) onTrack.set(driver.externalId, driver);
  }

  const placePoints = slots.reduce((sum, slot) => sum + slot.points, 0);
  return {
    slots,
    cars: [...onTrack.values()].map((driver) => ({
      driverExternalId: driver.externalId,
      driver: driverCar(driver, drivers, seasonYear),
      from: indexIn(predicted, driver),
      to: indexIn(finishers, driver),
    })),
    placePoints,
    extraPoints: score.total - placePoints,
    total: score.total,
    exactCount: slots.filter((slot) => slot.exact).length,
  };
}
