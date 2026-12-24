import { z } from "zod";

import { SESSION_TYPES } from "../domain";

/**
 * V2 Lot C — normalised live snapshot. The ingestion service maps OpenF1
 * `driver_number` values and stores this shape in `live_state.payload_json`;
 * the pure estimator only consumes it.
 */

export const liveDriverStateSchema = z.object({
  driverNumber: z.number().int().positive(),
  position: z.number().int().positive().nullable(),
  lapsCompleted: z.number().int().nonnegative().nullable(),
  /** Best lap in seconds, null while no valid lap is known. */
  bestLapSec: z.number().positive().nullable(),
  retired: z.boolean(),
  /**
   * V3 — optional live enrichment. Replay fixtures provide them; the F1
   * feed fills them all except `trackProgress`.
   */
  gapToLeader: z.string().nullish(),
  interval: z.string().nullish(),
  tyreCompound: z
    .enum(["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"])
    .nullish(),
  tyreAge: z.number().int().nonnegative().nullish(),
  trackProgress: z.number().min(0).max(1).nullish(),
});

export const liveStatePayloadSchema = z.object({
  capturedAtUtc: z.string(),
  sessionType: z.enum(SESSION_TYPES),
  /** OpenF1 session key, kept for audit/debug only. */
  openf1SessionKey: z.number().int().nullable(),
  drivers: z.array(liveDriverStateSchema),
  safetyCarDeployed: z.boolean().nullable(),
  /** Absent from the states stored before the lap counter existed. */
  currentLap: z.number().int().positive().nullish(),
  totalLaps: z.number().int().positive().nullish(),
});

export type LiveDriverState = z.infer<typeof liveDriverStateSchema>;
export type LiveStatePayload = z.infer<typeof liveStatePayloadSchema>;

export function parseLiveStatePayload(
  value: unknown,
): LiveStatePayload | null {
  const parsed = liveStatePayloadSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
