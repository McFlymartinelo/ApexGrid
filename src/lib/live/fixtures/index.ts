import type { LiveReplayFixture } from "../replay";
import { ABU_DHABI_2026_REPLAY } from "./abu-dhabi-2026";

export const LIVE_REPLAY_FIXTURES: Record<string, LiveReplayFixture> = {
  "abu-dhabi-2026": ABU_DHABI_2026_REPLAY,
};

export function getReplayFixture(key: string): LiveReplayFixture | null {
  return LIVE_REPLAY_FIXTURES[key] ?? null;
}
