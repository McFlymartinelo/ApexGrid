import { carSpec, type CarKey } from "./car-3d/specs";
import { driverLastName } from "./driver-name";
import { constructorIdForTeamName } from "./f1-metadata";
import type { WeekendDriver } from "./weekend-types";

/** What it takes to draw a driver's car from above. */
export type DriverCar = {
  name: string;
  number: number | null;
  /** Team colour. */
  color: string;
  /** Null for a season without 3D models. */
  car: CarKey | null;
  /** 0 or 1: rank among the active drivers of the same team. */
  teammate: number;
};

export function driverCar(
  driver: WeekendDriver,
  drivers: readonly WeekendDriver[],
  seasonYear: number,
): DriverCar {
  const index = drivers
    .filter((entry) => entry.isActive && entry.teamName === driver.teamName)
    .findIndex((entry) => entry.externalId === driver.externalId);
  return {
    name: driverLastName(driver.fullName),
    number: driver.number,
    color: driver.teamColorHex,
    car:
      carSpec(constructorIdForTeamName(driver.teamName), seasonYear)?.key ??
      null,
    teammate: Math.max(0, index) % 2,
  };
}
