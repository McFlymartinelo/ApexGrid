export type RankableMember = {
  userId: string;
  displayName: string;
  totalPoints: number;
  lastFinalPoints: number;
  provisional: boolean;
  isMe: boolean;
  isOwner: boolean;
  avatarSeed: string;
  avatarColor?: string | null;
  avatarVersion?: number | null;
};

/**
 * §4 — League ranking: total season points, then points on the last FINAL
 * session, then alphabetical order (French locale). The user id is a final
 * deterministic fallback for identical display names.
 */
export function rankMembers<T extends RankableMember>(members: readonly T[]): T[] {
  return [...members].sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) {
      return b.totalPoints - a.totalPoints;
    }
    if (b.lastFinalPoints !== a.lastFinalPoints) {
      return b.lastFinalPoints - a.lastFinalPoints;
    }
    const byName = a.displayName.localeCompare(b.displayName, "fr", {
      sensitivity: "base",
    });
    if (byName !== 0) return byName;
    return a.userId.localeCompare(b.userId);
  });
}
