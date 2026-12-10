import type { WeekendDriver } from "./weekend-types";

/**
 * Drivers offered by the admin result panel.
 *
 * Active drivers are the normal candidates, but a stored result is the source
 * of truth for its session: when it references a driver that is no longer
 * active (or that a partial sync never wrote), that driver must stay selectable.
 * Otherwise a P1 such as `max_verstappen` renders as a raw Jolpica id and
 * disappears from the podium/DNF controls, so the admin cannot correct the
 * result.
 */
export function buildAdminResultDrivers(
  seasonDrivers: readonly WeekendDriver[],
  referencedExternalIds: readonly (string | null | undefined)[] = [],
): WeekendDriver[] {
  const selected = new Map<string, WeekendDriver>();
  for (const driver of seasonDrivers) {
    if (driver.isActive) selected.set(driver.externalId, driver);
  }

  const byExternalId = new Map(
    seasonDrivers.map((driver) => [driver.externalId, driver]),
  );
  for (const externalId of referencedExternalIds) {
    if (!externalId || selected.has(externalId)) continue;
    const driver = byExternalId.get(externalId);
    if (driver) selected.set(externalId, driver);
  }

  return [...selected.values()];
}
