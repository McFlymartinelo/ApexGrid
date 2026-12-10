import type { PaddockDnfBucket } from "./domain";
import {
  paddockSharePctForAnswer,
  resolveDnfBucket,
  resolvePaddockDuel,
  resolveSafetyCarDeployed,
  type PaddockClassification,
  type PaddockDnfBucketResolution,
  type PaddockDuelResolution,
  type PaddockSafetyCarResolution,
} from "./paddock";
import type { PaddockScoringInput } from "./scoring";

/**
 * V2 Lot A — pure assembly of the Paddock scoring context of one RACE.
 *
 * The database layer only loads rows; shares, duel and bucket resolutions are
 * computed here so they can be tested without I/O.
 */

export type PaddockPickRow = {
  userId: string;
  duelDriverExternalId: string | null;
  safetyCarDeployed: boolean | null;
  dnfBucket: PaddockDnfBucket | null;
};

export type PaddockDuelDrivers = {
  driverAExternalId: string;
  driverBExternalId: string;
};

export type PaddockSessionContext = {
  duel: PaddockDuelResolution;
  safetyCar: PaddockSafetyCarResolution;
  dnfBucket: PaddockDnfBucketResolution;
  picksByUser: ReadonlyMap<string, PaddockPickRow>;
  /** Every answer given for the session, globally (not per league). */
  answers: {
    duel: readonly string[];
    safetyCar: readonly boolean[];
    dnfBucket: readonly PaddockDnfBucket[];
  };
};

const NO_PICK: Omit<PaddockPickRow, "userId"> = {
  duelDriverExternalId: null,
  safetyCarDeployed: null,
  dnfBucket: null,
};

export function buildPaddockSessionContext(input: {
  duel: PaddockDuelDrivers | null;
  picks: readonly PaddockPickRow[];
  official: PaddockClassification;
  /** Latest stored `payload_json.events`, null when not resolved yet. */
  events: { safetyCarDeployed: boolean | null } | null | undefined;
}): PaddockSessionContext {
  const picksByUser = new Map<string, PaddockPickRow>();
  const duelAnswers: string[] = [];
  const safetyCarAnswers: boolean[] = [];
  const dnfAnswers: PaddockDnfBucket[] = [];

  for (const pick of input.picks) {
    picksByUser.set(pick.userId, pick);
    if (pick.duelDriverExternalId !== null) {
      duelAnswers.push(pick.duelDriverExternalId);
    }
    if (pick.safetyCarDeployed !== null) {
      safetyCarAnswers.push(pick.safetyCarDeployed);
    }
    if (pick.dnfBucket !== null) {
      dnfAnswers.push(pick.dnfBucket);
    }
  }

  const duel: PaddockDuelResolution = input.duel
    ? resolvePaddockDuel({
        driverAExternalId: input.duel.driverAExternalId,
        driverBExternalId: input.duel.driverBExternalId,
        result: input.official,
      })
    : { status: "PENDING" };

  return {
    duel,
    safetyCar: resolveSafetyCarDeployed(
      input.events?.safetyCarDeployed ?? null,
    ),
    dnfBucket: resolveDnfBucket(input.official),
    picksByUser,
    answers: {
      duel: duelAnswers,
      safetyCar: safetyCarAnswers,
      dnfBucket: dnfAnswers,
    },
  };
}

/**
 * Scoring input of one player. A player without a `paddock_picks` row still
 * receives the three empty lines, exactly like an empty grid slot.
 */
export function paddockScoringInputForUser(
  context: PaddockSessionContext,
  userId: string,
): PaddockScoringInput {
  const pick = context.picksByUser.get(userId) ?? { userId, ...NO_PICK };

  return {
    picks: {
      duelDriverExternalId: pick.duelDriverExternalId,
      safetyCarDeployed: pick.safetyCarDeployed,
      dnfBucket: pick.dnfBucket,
    },
    duel: context.duel,
    safetyCar: context.safetyCar,
    dnfBucket: context.dnfBucket,
    sharesPct: {
      duel: pick.duelDriverExternalId
        ? paddockSharePctForAnswer(
            context.answers.duel,
            pick.duelDriverExternalId,
          )
        : null,
      safetyCar:
        pick.safetyCarDeployed !== null
          ? paddockSharePctForAnswer(
              context.answers.safetyCar,
              pick.safetyCarDeployed,
            )
          : null,
      dnfBucket:
        pick.dnfBucket !== null
          ? paddockSharePctForAnswer(context.answers.dnfBucket, pick.dnfBucket)
          : null,
    },
  };
}
