/**
 * Jolpica/Ergast driver identifiers are mostly stable, but a few drivers keep a
 * historical identifier that differs from the obvious one. Max Verstappen is
 * the canonical example: Ergast has always exposed `max_verstappen` for him so
 * that his father Jos keeps `verstappen`.
 *
 * When a feed or a legacy row uses the ambiguous id, every result/driver write
 * must resolve it to the canonical id, otherwise `drivers.external_id` and
 * `session_results.payload_json` silently disagree and a podium position can
 * disappear from the UI.
 */

export type DriverNameParts = {
  givenName?: string;
  familyName?: string;
};

type DriverAlias = {
  legacyId: string;
  givenName: string;
  familyName: string;
  canonicalId: string;
};

const DRIVER_ID_ALIASES: readonly DriverAlias[] = [
  {
    legacyId: "verstappen",
    givenName: "Max",
    familyName: "Verstappen",
    canonicalId: "max_verstappen",
  },
];

function normalizeName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Resolves an ambiguous legacy id only when the driver's name matches the
 * alias. Without name context the id is returned untouched: `verstappen` may
 * legitimately be Jos Verstappen.
 */
export function canonicalDriverId(
  driverId: string,
  name?: DriverNameParts,
): string {
  const alias = DRIVER_ID_ALIASES.find((entry) => entry.legacyId === driverId);
  if (!alias) return driverId;
  if (!name?.givenName || !name.familyName) return driverId;
  if (normalizeName(name.givenName) !== normalizeName(alias.givenName)) {
    return driverId;
  }
  if (normalizeName(name.familyName) !== normalizeName(alias.familyName)) {
    return driverId;
  }
  return alias.canonicalId;
}

export function splitFullName(fullName: string): DriverNameParts {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return {};
  return {
    givenName: parts.slice(0, -1).join(" "),
    familyName: parts[parts.length - 1],
  };
}

export function canonicalDriverIdFromFullName(
  driverId: string,
  fullName: string,
): string {
  return canonicalDriverId(driverId, splitFullName(fullName));
}

/** Legacy ids known to be aliases, used by the admin repair routine. */
export function isKnownLegacyDriverId(driverId: string): boolean {
  return DRIVER_ID_ALIASES.some((entry) => entry.legacyId === driverId);
}
