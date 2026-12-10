/**
 * V2 Lot A §2.1 — automatic teammate-duel selection.
 *
 * The most uncertain duel is the team whose two drivers are the closest in the
 * official Drivers' Championship. Pure so the tie-breaks are easy to test.
 */

export type DuelCandidateDriver = {
  driverId: string;
  externalId: string;
  teamName: string;
  /** Official championship position; null when the driver has no standing. */
  position: number | null;
};

export type PaddockDuelPair = {
  /** Better-placed driver. */
  driverAId: string;
  driverBId: string;
  teamName: string;
  positionGap: number;
};

function pairUp(
  teamName: string,
  first: DuelCandidateDriver & { position: number },
  second: DuelCandidateDriver & { position: number },
): PaddockDuelPair {
  const [a, b] =
    first.position <= second.position ? [first, second] : [second, first];
  return {
    driverAId: a.driverId,
    driverBId: b.driverId,
    teamName,
    positionGap: Math.abs(first.position - second.position),
  };
}

/**
 * Returns the closest pair, or null when no team has two ranked drivers.
 * Ties are broken alphabetically by team name for determinism.
 */
export function pickClosestTeammatePair(
  drivers: readonly DuelCandidateDriver[],
): PaddockDuelPair | null {
  const byTeam = new Map<
    string,
    Array<DuelCandidateDriver & { position: number }>
  >();

  for (const driver of drivers) {
    if (driver.position === null) continue;
    if (!Number.isInteger(driver.position) || driver.position <= 0) continue;
    const group = byTeam.get(driver.teamName) ?? [];
    group.push({ ...driver, position: driver.position });
    byTeam.set(driver.teamName, group);
  }

  let best: PaddockDuelPair | null = null;

  for (const [teamName, group] of byTeam) {
    if (group.length < 2) continue;
    for (let i = 0; i < group.length; i += 1) {
      for (let j = i + 1; j < group.length; j += 1) {
        const candidate = pairUp(teamName, group[i]!, group[j]!);
        if (
          !best ||
          candidate.positionGap < best.positionGap ||
          (candidate.positionGap === best.positionGap &&
            candidate.teamName.localeCompare(best.teamName, "fr") < 0)
        ) {
          best = candidate;
        }
      }
    }
  }

  return best;
}
