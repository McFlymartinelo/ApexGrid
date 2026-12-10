import type { ClassificationCategory } from "./classification";
import { isPaddockBetKey, type BetKey } from "./domain";
import type { ScoreBreakdownLine } from "./scoring";
import { parseOddToCents } from "./odds";

/** V1.5 §3.4 — weekend badges, one row per league/session/badge/player. */
export const BADGE_TYPES = [
  "LE_NEZ_CREUX",
  "LE_CHAT_NOIR",
  "L_ETERNEL_SECOND",
] as const;
export type BadgeType = (typeof BADGE_TYPES)[number];

export const BADGE_LABELS: Record<BadgeType, string> = {
  LE_NEZ_CREUX: "Le Nez Creux",
  LE_CHAT_NOIR: "Le Chat Noir",
  L_ETERNEL_SECOND: "L'Éternel Second",
};

export const BADGE_DESCRIPTIONS: Record<BadgeType, string> = {
  LE_NEZ_CREUX: "La plus grosse cote gagnante du week-end.",
  LE_CHAT_NOIR: "Le DNF/DNS/DSQ avec le moins de tours pronostiqué.",
  L_ETERNEL_SECOND: "Les 3 pilotes du podium, zéro position exacte.",
};

export type BadgeMemberInput = {
  userId: string;
  submittedAtUtc: Date;
  picks: {
    p1: string | null;
    p2: string | null;
    p3: string | null;
    pole: string | null;
    fastest_lap: string | null;
    dnf: string | null;
  };
  lines: readonly ScoreBreakdownLine[];
};

export type DriverResultStatus = {
  driverExternalId: string;
  category: ClassificationCategory;
  lapsCompleted: number | null;
};

export type BadgeAwardDraft = {
  badgeType: BadgeType;
  userId: string;
  valueJson: Record<string, unknown>;
};

export type NezCreuxValue = {
  bet: BetKey;
  odd: string;
  points: number;
};

export type ChatNoirValue = {
  bet: "p1" | "p2" | "p3" | "pole" | "fastest_lap";
  driverExternalId: string;
  category: "DNF" | "DNS" | "DSQ";
  lapsCompleted: number | null;
};

export type EternelSecondValue = {
  picks: [string, string, string];
  podium: [string, string, string];
};

/**
 * V1.5 §3.4 — computes the three badges for one league and one RACE.
 * Requires at least two members with a grid. Pure, so ties and edge cases are
 * unit-tested without a database.
 */
export function computeLeagueBadges(input: {
  members: readonly BadgeMemberInput[];
  podium: readonly [string | null, string | null, string | null];
  driverStatus: readonly DriverResultStatus[];
}): BadgeAwardDraft[] {
  if (input.members.length < 2) return [];

  const awards: BadgeAwardDraft[] = [];
  const nezCreux = computeNezCreux(input.members);
  if (nezCreux) awards.push(nezCreux);

  const chatNoir = computeChatNoir(input.members, input.driverStatus);
  if (chatNoir) awards.push(chatNoir);

  awards.push(...computeEternelSecond(input.members, input.podium));

  return awards;
}

function oddCents(odd: string | null): number {
  if (!odd) return -1;
  try {
    return parseOddToCents(odd);
  } catch {
    return -1;
  }
}

/** The Nez Creux badge only looks at odds-based (grid) lines. */
function isGridBet(bet: ScoreBreakdownLine["bet"]): bet is BetKey {
  return !isPaddockBetKey(bet);
}

function bestWinningLine(
  lines: readonly ScoreBreakdownLine[],
): { line: ScoreBreakdownLine & { bet: BetKey }; cents: number } | null {
  let best: {
    line: ScoreBreakdownLine & { bet: BetKey };
    cents: number;
  } | null = null;

  for (const line of lines) {
    if (!isGridBet(line.bet)) continue;
    if (line.points <= 0) continue;
    const cents = oddCents(line.odd);
    if (cents < 0) continue;

    if (
      !best ||
      cents > best.cents ||
      (cents === best.cents && line.points > best.line.points)
    ) {
      best = { line: { ...line, bet: line.bet }, cents };
    }
  }

  return best;
}

function computeNezCreux(
  members: readonly BadgeMemberInput[],
): BadgeAwardDraft | null {
  let winner:
    | {
        member: BadgeMemberInput;
        line: ScoreBreakdownLine & { bet: BetKey };
        cents: number;
      }
    | null = null;

  for (const member of members) {
    const best = bestWinningLine(member.lines);
    if (!best) continue;

    if (
      !winner ||
      best.cents > winner.cents ||
      (best.cents === winner.cents && best.line.points > winner.line.points) ||
      (best.cents === winner.cents &&
        best.line.points === winner.line.points &&
        member.submittedAtUtc.getTime() < winner.member.submittedAtUtc.getTime())
    ) {
      winner = {
        member,
        line: best.line,
        cents: best.cents,
      };
    }
  }

  if (!winner?.line.odd) return null;

  const value: NezCreuxValue = {
    bet: winner.line.bet,
    odd: winner.line.odd,
    points: winner.line.points,
  };

  return {
    badgeType: "LE_NEZ_CREUX",
    userId: winner.member.userId,
    valueJson: value,
  };
}

const CHAT_NOIR_BETS = [
  "p1",
  "p2",
  "p3",
  "pole",
  "fastest_lap",
] as const;

function computeChatNoir(
  members: readonly BadgeMemberInput[],
  driverStatus: readonly DriverResultStatus[],
): BadgeAwardDraft | null {
  const statusByDriver = new Map(
    driverStatus.map((status) => [status.driverExternalId, status]),
  );

  let winner:
    | {
        member: BadgeMemberInput;
        bet: (typeof CHAT_NOIR_BETS)[number];
        status: DriverResultStatus;
        laps: number;
      }
    | null = null;

  for (const member of members) {
    for (const bet of CHAT_NOIR_BETS) {
      const driverId = member.picks[bet];
      if (!driverId) continue;

      const status = statusByDriver.get(driverId);
      if (!status || status.category === "FINISHER") continue;

      const laps =
        status.category === "DNS"
          ? 0
          : (status.lapsCompleted ?? Number.MAX_SAFE_INTEGER);

      if (
        !winner ||
        laps < winner.laps ||
        (laps === winner.laps &&
          member.submittedAtUtc.getTime() <
            winner.member.submittedAtUtc.getTime())
      ) {
        winner = { member, bet, status, laps };
      }
    }
  }

  if (!winner) return null;

  const value: ChatNoirValue = {
    bet: winner.bet,
    driverExternalId: winner.status.driverExternalId,
    category: winner.status.category as "DNF" | "DNS" | "DSQ",
    lapsCompleted: winner.status.lapsCompleted,
  };

  return {
    badgeType: "LE_CHAT_NOIR",
    userId: winner.member.userId,
    valueJson: value,
  };
}

function computeEternelSecond(
  members: readonly BadgeMemberInput[],
  podium: readonly [string | null, string | null, string | null],
): BadgeAwardDraft[] {
  if (podium[0] === null || podium[1] === null || podium[2] === null) {
    return [];
  }

  const podiumSet = new Set(podium);
  const exactPodium: [string, string, string] = [
    podium[0],
    podium[1],
    podium[2],
  ];
  const awards: BadgeAwardDraft[] = [];

  for (const member of members) {
    const { p1, p2, p3 } = member.picks;
    if (!p1 || !p2 || !p3) continue;

    const sameDrivers =
      new Set([p1, p2, p3]).size === 3 &&
      [p1, p2, p3].every((driverId) => podiumSet.has(driverId));
    if (!sameDrivers) continue;

    const exactPositions =
      (p1 === podium[0] ? 1 : 0) +
      (p2 === podium[1] ? 1 : 0) +
      (p3 === podium[2] ? 1 : 0);
    if (exactPositions > 0) continue;

    const value: EternelSecondValue = {
      picks: [p1, p2, p3],
      podium: exactPodium,
    };
    awards.push({
      badgeType: "L_ETERNEL_SECOND",
      userId: member.userId,
      valueJson: value,
    });
  }

  return awards;
}
