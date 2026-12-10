/**
 * V2 Lot C — live league ranking.
 *
 * The live leaderboard adds the estimated points of the current session to the
 * official season totals. `prevRank` is the rank stored before this update, so
 * the UI can show `+2` / `−1` arrows.
 */

export type LiveRankInput = {
  userId: string;
  displayName: string;
  officialPoints: number;
  livePoints: number;
};

export type LiveRankRow = {
  userId: string;
  totalPoints: number;
  rank: number;
  prevRank: number | null;
};

export function computeLiveLeagueRanks(input: {
  members: readonly LiveRankInput[];
  previousRanks: ReadonlyMap<string, number>;
}): LiveRankRow[] {
  const sorted = [...input.members].sort((a, b) => {
    const totalA = a.officialPoints + a.livePoints;
    const totalB = b.officialPoints + b.livePoints;
    if (totalB !== totalA) return totalB - totalA;
    return (
      a.displayName.localeCompare(b.displayName, "fr", {
        sensitivity: "base",
      }) || a.userId.localeCompare(b.userId)
    );
  });

  return sorted.map((member, index) => ({
    userId: member.userId,
    totalPoints: member.officialPoints + member.livePoints,
    rank: index + 1,
    prevRank: input.previousRanks.get(member.userId) ?? null,
  }));
}
