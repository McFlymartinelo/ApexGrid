import { carSpec, type CarKey } from "./car-3d/specs";
import { driverCar } from "./driver-car";
import { driverLastName } from "./driver-name";
import { constructorIdForTeamName } from "./f1-metadata";
import type { WeekendDriver } from "./weekend-types";

/** Favourite driver at the wheel of the favourite team's car. */
export type MemberRide = {
  teamName: string;
  /** Colour of the car's team. */
  color: string;
  /** Null for a season without 3D models. */
  car: CarKey | null;
  /** 0 or 1: helmet colour, see `DRIVER_ACCENTS`. */
  accent: number;
  /** Null when only a team was chosen: the car then has no number. */
  driver: {
    name: string;
    code: string;
    number: number | null;
    headshotUrl: string | null;
    /** Colour of the team the driver really races for. */
    color: string;
  } | null;
};

/**
 * The two favourites are independent: Antonelli may drive a Ferrari, with his
 * own number. Without a favourite team, the driver keeps their real car.
 */
export function memberRide(
  favorites: { favoriteDriver: string | null; favoriteTeam: string | null },
  drivers: readonly WeekendDriver[],
  seasonYear: number,
): MemberRide | null {
  const driver = drivers.find(
    (entry) => entry.externalId === favorites.favoriteDriver,
  );
  const team =
    drivers.find((entry) => entry.teamName === favorites.favoriteTeam) ??
    driver;
  if (!team) return null;

  return {
    teamName: team.teamName,
    color: team.teamColorHex,
    car:
      carSpec(constructorIdForTeamName(team.teamName), seasonYear)?.key ?? null,
    accent: driver ? driverCar(driver, drivers, seasonYear).teammate : 0,
    driver: driver
      ? {
          name: driverLastName(driver.fullName),
          code: driver.code,
          number: driver.number,
          headshotUrl: driver.headshotUrl,
          color: driver.teamColorHex,
        }
      : null,
  };
}
