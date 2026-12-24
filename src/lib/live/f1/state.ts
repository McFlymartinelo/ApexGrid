import type { SessionType } from "../../domain";
import { detectSafetyCarDeployment } from "../../paddock";
import type { LiveSnapshot } from "../replay";
import type { LiveDriverState } from "../types";

/**
 * Official F1 live timing — pure state handling (no network, no database).
 *
 * The feed sends one full state per topic, then partial updates. This module
 * merges them and turns the result into the `LiveSnapshot` used by the rest of
 * the live pipeline. The feed is undocumented: every field is read defensively.
 */

export const F1_TOPICS = [
  "Heartbeat",
  "SessionInfo",
  "SessionStatus",
  "DriverList",
  "TimingData",
  "TimingAppData",
  "LapCount",
  "RaceControlMessages",
] as const;

export type F1Topics = Record<string, unknown>;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asObject(value: unknown): Json {
  return isObject(value) ? value : {};
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return isObject(value) ? Object.values(value) : [];
}

/**
 * Applies a partial update and returns a new value. Lists are patched with
 * objects keyed by index (`{"1": {...}}`); `_deleted` lists the removed keys.
 */
export function mergeF1Update(current: unknown, patch: unknown): unknown {
  if (!isObject(patch)) return patch;

  const { _deleted: deleted, ...changes } = patch;

  if (Array.isArray(current)) {
    const next = [...current];
    for (const [key, value] of Object.entries(changes)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0) continue;
      next[index] = mergeF1Update(next[index], value);
    }
    return next;
  }

  const next: Json = { ...asObject(current) };
  for (const [key, value] of Object.entries(changes)) {
    next[key] = mergeF1Update(next[key], value);
  }
  for (const key of asList(deleted)) {
    delete next[String(key)];
  }
  return next;
}

function toInt(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

/** `1:27.949` → 87.949. */
export function parseLapTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(?:(\d+):)?(\d{1,2}(?:\.\d+)?)$/.exec(value.trim());
  if (!match) return null;
  const seconds = Number(match[1] ?? 0) * 60 + Number(match[2]);
  return seconds > 0 ? Math.round(seconds * 1000) / 1000 : null;
}

/** `+1.672` is kept, `2L` becomes `+2 tr.`; the leader's `LAP 12` is dropped. */
function parseGap(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text === "" || /^LAP/i.test(text)) return null;
  const laps = /^\+?(\d+)\s*L(?:APS?)?$/i.exec(text);
  return laps ? `+${laps[1]} tr.` : text;
}

const COMPOUNDS = ["SOFT", "MEDIUM", "HARD", "INTERMEDIATE", "WET"] as const;

function parseTyre(
  appLine: Json,
): Pick<LiveDriverState, "tyreCompound" | "tyreAge"> {
  const stint = asObject(asList(appLine.Stints).at(-1));
  const age = toInt(stint.TotalLaps);
  return {
    tyreCompound:
      COMPOUNDS.find((compound) => compound === stint.Compound) ?? null,
    tyreAge: age !== null && age >= 0 ? age : null,
  };
}

export type F1SessionInfo = {
  /** Same value as the OpenF1 `session_key`. */
  key: number;
  type: SessionType | null;
  startsAtUtc: Date;
};

function parseOffsetMs(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = /^(-?)(\d{2}):(\d{2})(?::\d{2})?$/.exec(value.trim());
  if (!match) return null;
  const minutes = Number(match[2]) * 60 + Number(match[3]);
  return (match[1] === "-" ? -minutes : minutes) * 60_000;
}

export function readF1SessionInfo(topics: F1Topics): F1SessionInfo | null {
  const info = asObject(topics.SessionInfo);
  const key = toInt(info.Key);
  // `StartDate` is the local time of the circuit, without an offset.
  const local = Date.parse(`${String(info.StartDate)}Z`);
  const offset = parseOffsetMs(info.GmtOffset);
  if (key === null || Number.isNaN(local) || offset === null) return null;

  // A Sprint is published with the type "Race" and the name "Sprint".
  const type: SessionType | null =
    info.Type !== "Race" ? null : info.Name === "Sprint" ? "SPRINT" : "RACE";

  return { key, type, startsAtUtc: new Date(local - offset) };
}

/** Same bound as the OpenF1 matching: absorbs a delayed start. */
const MATCH_TOLERANCE_MS = 12 * 60 * 60 * 1000;

export function matchesF1Session(
  info: F1SessionInfo | null,
  session: { type: SessionType; startsAtUtc: Date },
): info is F1SessionInfo {
  return (
    info !== null &&
    info.type === session.type &&
    Math.abs(info.startsAtUtc.getTime() - session.startsAtUtc.getTime()) <=
      MATCH_TOLERANCE_MS
  );
}

/** `Finished` is the leader's flag: the others are still racing. */
export function isF1SessionOver(topics: F1Topics): boolean {
  const status = asObject(topics.SessionStatus).Status;
  return status === "Finalised" || status === "Ends";
}

export type F1SnapshotResult = {
  snapshot: LiveSnapshot;
  /** Drivers left out because their code is unknown in this season. */
  unknownCodes: string[];
};

/**
 * Drivers are matched by three-letter code: a race number can change during
 * the career (champion's #1), the code does not. Returns null until the feed
 * has sent the timing of at least one known driver.
 */
export function buildF1Snapshot(
  topics: F1Topics,
  numberByCode: ReadonlyMap<string, number>,
): F1SnapshotResult | null {
  const lines = asObject(asObject(topics.TimingData).Lines);
  const appLines = asObject(asObject(topics.TimingAppData).Lines);
  const driverList = asObject(topics.DriverList);

  const cars = Object.entries(lines).map(([number, value]) => {
    const line = asObject(value);
    return {
      number,
      line,
      code: String(asObject(driverList[number]).Tla ?? "").toUpperCase(),
      // Some retirements only ever get the `Stopped` flag.
      retired: line.Retired === true || line.Stopped === true,
      order:
        toInt(line.Position) ?? toInt(line.Line) ?? Number.MAX_SAFE_INTEGER,
    };
  });
  cars.sort((a, b) => a.order - b.order || Number(a.number) - Number(b.number));

  const drivers: LiveDriverState[] = [];
  const unknownCodes: string[] = [];
  let position = 0;

  for (const car of cars) {
    // Ranked again from the running cars: two cars can share a position for an
    // instant between two updates, and the estimator needs unique positions.
    if (!car.retired) position += 1;

    const driverNumber = numberByCode.get(car.code);
    if (driverNumber === undefined) {
      unknownCodes.push(car.code || `#${car.number}`);
      continue;
    }

    const leading = !car.retired && position === 1;
    const laps = toInt(car.line.NumberOfLaps);
    drivers.push({
      driverNumber,
      position: car.retired ? null : position,
      lapsCompleted: laps !== null && laps >= 0 ? laps : null,
      bestLapSec: parseLapTime(asObject(car.line.BestLapTime).Value),
      retired: car.retired,
      gapToLeader: car.retired
        ? null
        : leading
          ? "—"
          : parseGap(car.line.GapToLeader),
      interval: car.retired
        ? null
        : leading
          ? "—"
          : parseGap(asObject(car.line.IntervalToPositionAhead).Value),
      ...(car.retired
        ? { tyreCompound: null, tyreAge: null }
        : parseTyre(asObject(appLines[car.number]))),
      // Car locations are not part of the anonymous feed.
      trackProgress: null,
    });
  }

  if (drivers.length === 0) return null;

  const lapCount = asObject(topics.LapCount);
  const currentLap = toInt(lapCount.CurrentLap);
  const totalLaps = toInt(lapCount.TotalLaps);

  return {
    unknownCodes,
    snapshot: {
      drivers,
      currentLap: currentLap !== null && currentLap > 0 ? currentLap : null,
      totalLaps: totalLaps !== null && totalLaps > 0 ? totalLaps : null,
      safetyCarDeployed: detectSafetyCarDeployment(
        asList(asObject(topics.RaceControlMessages).Messages).map((entry) => {
          const message = asObject(entry);
          return {
            category: String(message.Category ?? ""),
            message: String(message.Message ?? ""),
            flag: String(message.Flag ?? ""),
          };
        }),
      ),
    },
  };
}

/**
 * Everything the estimated points depend on. Gaps, tyres and laps change
 * constantly without moving a single point: the caller can skip the scoring.
 */
export function f1ScoringKey(snapshot: LiveSnapshot): string {
  const fastest = snapshot.drivers
    .filter((driver) => driver.bestLapSec !== null)
    .sort(
      (a, b) =>
        a.bestLapSec! - b.bestLapSec! || a.driverNumber - b.driverNumber,
    )[0];
  return JSON.stringify([
    snapshot.safetyCarDeployed,
    fastest?.driverNumber ?? null,
    snapshot.drivers.map((driver) => [
      driver.driverNumber,
      driver.position,
      driver.retired ? driver.lapsCompleted : null,
    ]),
  ]);
}
