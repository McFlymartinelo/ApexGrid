import {
  SESSION_LABELS,
  type SessionType,
} from "../domain";
import { countryFlag } from "../country-flags";
import type { PushPayload } from "../push/service";

/** Pure timing and wording of the weekend pushes: no database, no network. */

const MINUTE_MS = 60_000;
export const START_NOTICE_MS = 60 * MINUTE_MS;

const MORNING_HOUR = 9;
/** A worker restarted late still sends the morning push, but not at night. */
const MORNING_END_HOUR = 12;

export function notificationsTimeZone(): string {
  return process.env.NOTIFICATIONS_TIMEZONE?.trim() || "Europe/Paris";
}

function localParts(date: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export type MorningWindow = { day: string; from: Date; to: Date };

/**
 * Deadlines announced this morning: everything the 1 h notice does not cover
 * yet, up to the point where tomorrow's morning push takes over. A 06:00
 * qualifying (Australia, Japan) is therefore announced the day before.
 */
export function morningWindow(
  now: Date,
  timeZone: string,
): MorningWindow | null {
  const local = localParts(now, timeZone);
  if (
    local.minutes < MORNING_HOUR * 60 ||
    local.minutes >= MORNING_END_HOUR * 60
  ) {
    return null;
  }
  const untilNextMorning =
    (24 * 60 - (local.minutes - MORNING_HOUR * 60)) * MINUTE_MS;
  return {
    day: local.day,
    from: new Date(now.getTime() + START_NOTICE_MS),
    to: new Date(now.getTime() + untilNextMorning + START_NOTICE_MS),
  };
}

export type SessionRef = {
  id: string;
  type: SessionType;
  grandPrixId: string;
  grandPrixName: string;
  grandPrixCountry: string;
  startsAtUtc: Date;
  lockAtUtc: Date;
  /** When the pole pick freezes, see `poleLockAt`. */
  poleLockAtUtc: Date | null;
};

/** A session the player has a grid for, and whether its pole is filled. */
export type PlayerGrids = ReadonlyMap<string, { hasPole: boolean }>;

/** Something the player has not filled yet: a whole grid, or only its pole. */
export type Todo = { session: SessionRef; label: string; deadline: Date };

const POLE_LABELS: Partial<Record<SessionType, string>> = {
  SPRINT: "Pole du Sprint",
  RACE: "Pole de la Course",
};

/** What is still missing in the open sessions, soonest deadline first. */
export function missingPicks(
  openSessions: readonly SessionRef[],
  grids: PlayerGrids,
): Todo[] {
  return openSessions
    .flatMap((session): Todo[] => {
      const grid = grids.get(session.id);
      const todos: Todo[] = [];
      if (session.poleLockAtUtc && !grid?.hasPole) {
        todos.push({
          session,
          label: POLE_LABELS[session.type] ?? "Pole",
          deadline: session.poleLockAtUtc,
        });
      }
      if (!grid) {
        todos.push({
          session,
          label: SESSION_LABELS[session.type],
          deadline: session.lockAtUtc,
        });
      }
      return todos;
    })
    .sort(
      (a, b) =>
        a.deadline.getTime() - b.deadline.getTime() ||
        a.session.startsAtUtc.getTime() - b.session.startsAtUtc.getTime(),
    );
}

function sessionUrl(
  page: "/grid" | "/gp",
  session: Pick<SessionRef, "grandPrixId" | "type">,
): string {
  return `${page}?gp=${session.grandPrixId}&session=${session.type}`;
}

function joinLabels(todos: readonly Todo[]): string {
  return todos.map((todo) => todo.label).join(" + ");
}

/** "🇳🇱 GP des Pays-Bas": short enough for a phone notification. */
function grandPrixLabel(
  session: Pick<SessionRef, "grandPrixName" | "grandPrixCountry">,
): string {
  const name = session.grandPrixName.replace(/^Grand Prix\b/, "GP");
  return `${countryFlag(session.grandPrixCountry)} ${name}`.trim();
}

/** `todos`: sorted by `missingPicks`, never empty. */
export function buildMorningPush(
  todos: readonly Todo[],
  day: string,
  timeZone: string,
): PushPayload {
  const first = todos[0];
  if (!first) throw new Error("Cannot build a morning push without picks.");

  const byDeadline = new Map<number, Todo[]>();
  for (const todo of todos) {
    const key = todo.deadline.getTime();
    byDeadline.set(key, [...(byDeadline.get(key) ?? []), todo]);
  }
  const deadlines = [...byDeadline.values()].map((group) => {
    const local = localParts(group[0]!.deadline, timeZone);
    return `${local.day === day ? "" : "Demain "}${local.time} · ${joinLabels(group)}`;
  });

  return {
    title: "🏁 Fais tes pronos",
    body: [`${grandPrixLabel(first.session)}, à valider avant :`, ...deadlines].join(
      "\n",
    ),
    url: sessionUrl("/grid", first.session),
    tag: `morning:${day}`,
    action: "Faire ma grille",
  };
}

export type StartEvent = {
  /** Stable key for the deduplication log. */
  ref: string;
  label: string;
  startsAtUtc: Date;
  session: SessionRef;
};

/** Qualifying, sprint qualifying, sprint and race starting within the hour. */
export function dueStartEvents(
  sessions: readonly SessionRef[],
  now: Date,
): StartEvent[] {
  const isDue = (date: Date) => {
    const left = date.getTime() - now.getTime();
    // One minute of tolerance: the cron may fire slightly early.
    return left > 0 && left <= START_NOTICE_MS + MINUTE_MS;
  };

  return sessions
    .filter((session) => isDue(session.startsAtUtc))
    .map((session) => ({
      ref: `${session.id}:${session.type}`,
      label: SESSION_LABELS[session.type],
      startsAtUtc: session.startsAtUtc,
      session,
    }));
}

export function buildStartPush(input: {
  event: StartEvent;
  /** Open sessions of the same Grand Prix. */
  openSessions: readonly SessionRef[];
  grids: PlayerGrids;
  now: Date;
  timeZone: string;
}): PushPayload {
  const { event, openSessions, grids, now, timeZone } = input;
  const startsAt = event.startsAtUtc.getTime();
  const minutes = Math.round((startsAt - now.getTime()) / MINUTE_MS);
  const time = localParts(event.startsAtUtc, timeZone).time;
  const missing = missingPicks(openSessions, grids).filter(
    (todo) => todo.deadline.getTime() === startsAt,
  );
  const ownGridCloses = openSessions.some(
    (session) =>
      session.id === event.session.id &&
      session.lockAtUtc.getTime() === startsAt,
  );

  let detail = "";
  if (missing.length > 0) {
    detail = `\n✏️ À valider : ${joinLabels(missing)}`;
  } else if (ownGridCloses) {
    detail = "\n✅ Grille validée, modifiable jusqu'au départ";
  }

  return {
    title: `⏱️ ${event.label} dans ${minutes >= 55 ? "1 h" : `${Math.max(1, minutes)} min`}`,
    body: `${grandPrixLabel(event.session)}, départ à ${time}${detail}`,
    url: missing[0]
      ? sessionUrl("/grid", missing[0].session)
      : sessionUrl("/gp", event.session),
    tag: `start:${event.ref}`,
    action: missing.length > 0 ? "Faire ma grille" : "Voir la séance",
  };
}

/** No points in the text: the result stays a surprise until the app opens. */
export function buildScoreReadyPush(session: SessionRef): PushPayload {
  return {
    title: "🏆 Ton score est arrivé",
    body: `${grandPrixLabel(session)}\n${SESSION_LABELS[session.type]} : viens voir ton résultat`,
    url: sessionUrl("/gp", session),
    tag: `score:${session.id}`,
    action: "Voir mon score",
  };
}
