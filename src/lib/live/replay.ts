import type { LiveDriverState } from "./types";

/**
 * V2 Lot C — replay source. Each `poll()` returns the next snapshot, so the
 * worker's interval controls the accelerated speed. No network, no secret.
 */

export type LiveReplaySnapshot = {
  drivers: LiveDriverState[];
  safetyCarDeployed: boolean;
  /** Lap being raced by the leader, null or absent when unknown. */
  currentLap?: number | null;
  totalLaps?: number | null;
};

export type LiveReplayFixture = {
  name: string;
  sessionKey: number;
  sessionType: "RACE" | "SPRINT";
  snapshots: LiveReplaySnapshot[];
};

export type LiveSnapshot = LiveReplaySnapshot;

export type LiveSource = {
  /** Null means the replay is finished. */
  poll(): Promise<LiveSnapshot | null>;
  reset(): void;
};

export function createReplaySource(fixture: LiveReplayFixture): LiveSource {
  let index = 0;

  return {
    async poll(): Promise<LiveSnapshot | null> {
      if (index >= fixture.snapshots.length) return null;
      const snapshot = fixture.snapshots[index];
      index += 1;
      return snapshot
        ? {
            ...snapshot,
            drivers: snapshot.drivers.map((driver) => ({ ...driver })),
          }
        : null;
    },
    reset(): void {
      index = 0;
    },
  };
}
