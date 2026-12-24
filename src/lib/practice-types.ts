import type { ExtraSessionType } from "./domain";

/**
 * Practice/shootout results are stored as JSON on `grands_prix.extra_sessions_json`
 * (same payload as the schedule) so the weekend page never calls OpenF1 at
 * render time. Everything OpenF1 returns is normalised here first.
 */

export type PracticeTyreCompound =
  | "SOFT"
  | "MEDIUM"
  | "HARD"
  | "INTERMEDIATE"
  | "WET";

export type PracticeCompoundUsage = {
  compound: PracticeTyreCompound;
  laps: number;
};

export type PracticeResultRowJson = {
  position: number | null;
  driverNumber: number | null;
  code: string;
  fullName: string;
  teamName: string;
  teamColorHex: string;
  /** Best lap in seconds, e.g. 80.267. */
  bestLapSeconds: number | null;
  /** Gap to the session leader in seconds (0 for P1). */
  gapSeconds: number | null;
  laps: number | null;
  /** Compounds used, most used first. */
  compounds: PracticeCompoundUsage[];
};

export type PracticeSessionResultJson = {
  sessionKey: number;
  fetchedAtUtc: string;
  rows: PracticeResultRowJson[];
};

export type ExtraSessionJson = {
  type: ExtraSessionType;
  startsAtUtc: string;
  endsAtUtc: string;
  /** Null/absent until the session has run and been synced from OpenF1. */
  result?: PracticeSessionResultJson | null;
};

export const PRACTICE_COMPOUND_LABELS: Record<PracticeTyreCompound, string> = {
  SOFT: "Tendre",
  MEDIUM: "Medium",
  HARD: "Dur",
  INTERMEDIATE: "Inter",
  WET: "Pluie",
};

export const PRACTICE_COMPOUND_SHORT: Record<PracticeTyreCompound, string> = {
  SOFT: "S",
  MEDIUM: "M",
  HARD: "H",
  INTERMEDIATE: "I",
  WET: "W",
};

/** Tailwind classes for a compound chip (border + text + background). */
export const PRACTICE_COMPOUND_CLASSES: Record<
  PracticeTyreCompound,
  string
> = {
  SOFT: "border-rose-500/40 bg-rose-500/10 text-rose-300",
  MEDIUM: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  HARD: "border-slate-400/40 bg-slate-400/10 text-slate-200",
  INTERMEDIATE: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
  WET: "border-sky-500/40 bg-sky-500/10 text-sky-300",
};

export function isPracticeTyreCompound(
  value: string,
): value is PracticeTyreCompound {
  return (
    value === "SOFT" ||
    value === "MEDIUM" ||
    value === "HARD" ||
    value === "INTERMEDIATE" ||
    value === "WET"
  );
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseCompoundUsage(value: unknown): PracticeCompoundUsage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as { compound?: unknown; laps?: unknown };
    if (
      typeof item.compound !== "string" ||
      !isPracticeTyreCompound(item.compound) ||
      !isFiniteNumber(item.laps) ||
      item.laps <= 0
    ) {
      return [];
    }
    return [{ compound: item.compound, laps: Math.round(item.laps) }];
  });
}

function parseResultRow(value: unknown): PracticeResultRowJson | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const nullableNumber = (input: unknown) =>
    input === null || input === undefined
      ? null
      : isFiniteNumber(input)
        ? input
        : null;
  const text = (input: unknown, fallback: string) =>
    typeof input === "string" && input.length > 0 ? input : fallback;

  return {
    position: nullableNumber(item.position),
    driverNumber: nullableNumber(item.driverNumber),
    code: text(item.code, "—"),
    fullName: text(item.fullName, "Pilote"),
    teamName: text(item.teamName, "—"),
    teamColorHex: text(item.teamColorHex, "#9ca3af"),
    bestLapSeconds: nullableNumber(item.bestLapSeconds),
    gapSeconds: nullableNumber(item.gapSeconds),
    laps: nullableNumber(item.laps),
    compounds: parseCompoundUsage(item.compounds),
  };
}

function parseResult(value: unknown): PracticeSessionResultJson | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  if (!isFiniteNumber(item.sessionKey) || !Array.isArray(item.rows)) {
    return null;
  }
  const rows = item.rows.flatMap((row) => {
    const parsed = parseResultRow(row);
    return parsed ? [parsed] : [];
  });
  if (rows.length === 0) return null;
  return {
    sessionKey: item.sessionKey,
    fetchedAtUtc:
      typeof item.fetchedAtUtc === "string"
        ? item.fetchedAtUtc
        : new Date(0).toISOString(),
    rows,
  };
}

/**
 * Validates the JSON stored in `grands_prix.extra_sessions_json`. Malformed
 * entries are dropped so a bad payload never breaks the weekend page.
 */
export function parseExtraSessionsJson(value: unknown): ExtraSessionJson[] {
  if (!Array.isArray(value)) return [];

  const sessions = value.flatMap((entry): ExtraSessionJson[] => {
    if (!entry || typeof entry !== "object") return [];
    const item = entry as Record<string, unknown>;
    if (
      typeof item.type !== "string" ||
      !(
        item.type === "FP1" ||
        item.type === "FP2" ||
        item.type === "FP3" ||
        item.type === "SPRINT_QUALIFYING"
      ) ||
      typeof item.startsAtUtc !== "string" ||
      typeof item.endsAtUtc !== "string"
    ) {
      return [];
    }
    const startsAt = new Date(item.startsAtUtc);
    const endsAt = new Date(item.endsAtUtc);
    if (
      Number.isNaN(startsAt.getTime()) ||
      Number.isNaN(endsAt.getTime()) ||
      endsAt.getTime() <= startsAt.getTime()
    ) {
      return [];
    }
    return [
      {
        type: item.type,
        startsAtUtc: startsAt.toISOString(),
        endsAtUtc: endsAt.toISOString(),
        result: parseResult(item.result),
      },
    ];
  });

  return sessions.sort((a, b) => a.startsAtUtc.localeCompare(b.startsAtUtc));
}

const HOUR_MS = 60 * 60_000;

/**
 * True when a finished session must be read from OpenF1. Sprint qualifying is
 * read again the next day: it gives points, and stewards may delete a lap or
 * exclude a driver after the first publication.
 */
export function needsPracticeSync(
  session: ExtraSessionJson,
  now: Date,
): boolean {
  const endsAt = new Date(session.endsAtUtc).getTime();
  const age = now.getTime() - endsAt;
  if (age < 0) return false;
  if (!session.result) return true;
  return (
    session.type === "SPRINT_QUALIFYING" &&
    age >= 12 * HOUR_MS &&
    age < 72 * HOUR_MS &&
    Date.parse(session.result.fetchedAtUtc) < endsAt + 12 * HOUR_MS
  );
}

/**
 * Rebuilds the schedule while keeping already-synced results. `syncCalendar`
 * runs daily and must never wipe practice classifications.
 */
export function mergeExtraSessions(
  schedule: readonly ExtraSessionJson[],
  existingJson: unknown,
): ExtraSessionJson[] {
  const existingByType = new Map(
    parseExtraSessionsJson(existingJson)
      .filter((session) => session.result !== null)
      .map((session) => [session.type, session]),
  );

  return schedule.map((session) => {
    const previous = existingByType.get(session.type);
    // Only keep a result when it belongs to the same scheduled session.
    return previous && previous.startsAtUtc === session.startsAtUtc
      ? { ...session, result: previous.result }
      : session;
  });
}

/** 80.267 → "1:20.267" (practice times are always within the hour). */
export function formatLapSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) {
    return "—";
  }
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds - minutes * 60;
  return `${minutes}:${remainder.toFixed(3).padStart(6, "0")}`;
}

/** 0.421 → "+0.421", 0 → "—". */
export function formatGapSeconds(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  if (seconds === 0) return "—";
  return `+${seconds.toFixed(3)}`;
}
