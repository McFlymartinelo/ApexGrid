/**
 * V2.1 — pronostics de saison : champion du monde pilote et écurie championne.
 *
 * Règles pures (aucun accès DB) : verrouillage, validation, points. Les points
 * sont des entiers, comme `session_scores.points_awarded`, et s'ajoutent au
 * total de saison dans les ligues une fois le championnat terminé.
 */

export const SEASON_PICK_KINDS = ["DRIVER_CHAMPION", "CONSTRUCTOR_CHAMPION"] as const;
export type SeasonPickKind = (typeof SEASON_PICK_KINDS)[number];

export const SEASON_PICK_LABELS: Record<SeasonPickKind, string> = {
  DRIVER_CHAMPION: "Champion du monde pilote",
  CONSTRUCTOR_CHAMPION: "Écurie championne",
};

/** Bonus de points si le pronostic de saison est exact. */
export const SEASON_PICK_POINTS: Record<SeasonPickKind, number> = {
  DRIVER_CHAMPION: 50,
  CONSTRUCTOR_CHAMPION: 30,
};

export type SeasonPickState = "OPEN" | "LOCKED" | "WON" | "LOST";

/**
 * Les pronostics de saison se ferment au départ du premier Grand Prix : après,
 * ils ne seraient plus un pari mais une lecture du classement.
 */
export function seasonPicksLockAt(firstGrandPrixStartsAt: Date | null): Date | null {
  return firstGrandPrixStartsAt;
}

export function areSeasonPicksOpen(
  firstGrandPrixStartsAt: Date | null,
  now: Date,
): boolean {
  const lockAt = seasonPicksLockAt(firstGrandPrixStartsAt);
  return lockAt === null || now.getTime() < lockAt.getTime();
}

export type SeasonPickInput = {
  kind: SeasonPickKind;
  /** `drivers.external_id` pour DRIVER_CHAMPION, nom d'écurie sinon. */
  choice: string;
};

export type SeasonPickValidation =
  | { ok: true; value: string }
  | { ok: false; error: "INVALID_CHOICE" };

/** Le choix doit appartenir aux options actives de la saison. */
export function validateSeasonPickChoice(
  choice: string,
  allowed: readonly string[],
): SeasonPickValidation {
  return allowed.includes(choice)
    ? { ok: true, value: choice }
    : { ok: false, error: "INVALID_CHOICE" };
}

export type SeasonChampions = {
  /** `drivers.external_id` du champion, null tant que la saison n'est pas finie. */
  driverExternalId: string | null;
  constructorName: string | null;
};

export function seasonPickState(args: {
  kind: SeasonPickKind;
  choice: string;
  open: boolean;
  champions: SeasonChampions;
}): SeasonPickState {
  const winner =
    args.kind === "DRIVER_CHAMPION"
      ? args.champions.driverExternalId
      : args.champions.constructorName;
  if (winner === null) return args.open ? "OPEN" : "LOCKED";
  return winner === args.choice ? "WON" : "LOST";
}

export function seasonPickPoints(state: SeasonPickState, kind: SeasonPickKind): number {
  return state === "WON" ? SEASON_PICK_POINTS[kind] : 0;
}
