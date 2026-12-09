import Link from "next/link";
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Flag,
  MapPin,
  Trophy,
} from "lucide-react";

import { LocalTime } from "@/components/grid/local-time";
import { STATUS_DOT_CLASSES, StatusBadge } from "@/components/grid/status-badge";
import type { CalendarGrandPrixView, CalendarView } from "@/lib/calendar-types";

function Podium({ grandPrix }: { grandPrix: CalendarGrandPrixView }) {
  if (grandPrix.podium.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="flex items-center gap-1 font-mono text-[11px] uppercase text-textMuted">
        <Trophy className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
        Podium
      </span>
      {grandPrix.podium.map((entry) => (
        <span
          key={entry.driverExternalId}
          title={`${entry.fullName} · ${entry.teamName}`}
          className="flex items-center gap-1 rounded-lg border border-borderSubtle bg-bgMain px-1.5 py-0.5 font-mono text-[11px]"
        >
          <span
            aria-hidden="true"
            className="h-3 w-0.5 rounded-full"
            style={{ backgroundColor: entry.teamColorHex }}
          />
          <span className="text-textMuted">P{entry.position}</span>
          <strong className="text-textMain">{entry.code}</strong>
        </span>
      ))}
    </div>
  );
}

function GrandPrixCard({ grandPrix }: { grandPrix: CalendarGrandPrixView }) {
  const pointsLabel =
    grandPrix.points === null
      ? null
      : grandPrix.points === 0
        ? "0 pt"
        : `+${grandPrix.points} pts`;

  return (
    <article className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2.5">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-racingRed/30 bg-racingRed/10 font-mono text-[11px] font-black text-racingRedLight">
            R{String(grandPrix.round).padStart(2, "0")}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-extrabold text-textMain">
              {grandPrix.name}
            </h3>
            <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-textMuted">
              <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
              {grandPrix.circuitName} · {grandPrix.country}
            </p>
          </div>
        </div>
        <StatusBadge status={grandPrix.status} />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-y border-borderSubtle py-2 text-[11px] text-textMuted">
        <span className="flex items-center gap-1.5">
          <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
          <LocalTime
            iso={grandPrix.raceStartsAtUtc}
            mode="datetime"
            className="font-mono text-textMain"
          />
        </span>
        {pointsLabel && (
          <span className="flex items-center gap-1 rounded-lg border border-telemetry/30 bg-telemetry/10 px-2 py-0.5 font-mono font-bold text-telemetry">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            {pointsLabel}
            {grandPrix.provisional && (
              <span className="font-normal text-telemetry/80">provisoire</span>
            )}
          </span>
        )}
      </div>

      <div
        className="grid gap-2"
        style={{
          gridTemplateColumns: `repeat(${Math.max(grandPrix.sessions.length, 1)}, minmax(0, 1fr))`,
        }}
      >
        {grandPrix.sessions.map((session) => (
          <Link
            key={session.id}
            href={`/grid?gp=${grandPrix.id}&session=${session.type}`}
            title={`${session.label} · ${session.status}`}
            className={`min-h-touch rounded-xl border p-2 transition ${
              session.canPredict
                ? "border-telemetry/30 bg-telemetry/5 hover:border-telemetry/60"
                : "border-borderSubtle bg-bgMain hover:border-gray-600"
            }`}
          >
            <span className="flex items-center justify-between gap-1">
              <span className="font-mono text-[11px] font-bold text-textMuted">
                {session.type}
              </span>
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT_CLASSES[session.status]}`}
              />
            </span>
            <span className="mt-0.5 block truncate text-[11px] font-extrabold text-textMain">
              {session.label}
            </span>
            <LocalTime
              iso={session.startsAtUtc}
              className="mt-0.5 block font-mono text-[11px] text-textMuted"
            />
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Podium grandPrix={grandPrix} />
        <Link
          href={`/gp?gp=${grandPrix.id}&session=RACE`}
          className="ml-auto flex min-h-touch items-center gap-1 text-[11px] font-bold text-telemetry"
        >
          Voir le week-end
          <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

function CalendarGroup({
  title,
  description,
  grandsPrix,
  empty,
  accent,
}: {
  title: string;
  description: string;
  grandsPrix: CalendarGrandPrixView[];
  empty: string;
  accent: "muted" | "live";
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-textMain">
            {accent === "live" ? (
              <span className="h-2 w-2 rounded-full bg-telemetry shadow-[0_0_10px_#00D2BE]" />
            ) : (
              <CalendarDays className="h-4 w-4 text-textMuted" aria-hidden="true" />
            )}
            {title}
          </h2>
          <p className="mt-0.5 text-[11px] text-textMuted">{description}</p>
        </div>
        <span className="shrink-0 rounded-full border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
          {grandsPrix.length}
        </span>
      </div>

      {grandsPrix.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-borderSubtle bg-surface/50 px-4 py-3 text-[11px] text-textMuted">
          {empty}
        </p>
      ) : (
        <div className="space-y-2.5">
          {grandsPrix.map((grandPrix) => (
            <GrandPrixCard key={grandPrix.id} grandPrix={grandPrix} />
          ))}
        </div>
      )}
    </section>
  );
}

export function CalendarTimeline({ view }: { view: CalendarView }) {
  const seasonComplete =
    view.past.length > 0 &&
    view.current.length === 0 &&
    view.upcoming.length === 0;

  return (
    <div className="space-y-5">
      {seasonComplete && (
        <p className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-[11px] leading-relaxed text-emerald-200">
          Saison {view.seasonYear} terminée : les {view.past.length} manches sont
          disponibles. Les résultats restent consultables en lecture seule.
        </p>
      )}

      {view.past.length === 0 &&
        view.current.length === 0 &&
        view.upcoming.length === 0 && (
          <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
            <span className="grid h-11 w-11 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted">
              <Flag className="h-5 w-5" aria-hidden="true" />
            </span>
            <h2 className="mt-3 text-sm font-extrabold text-textMain">
              Calendrier vide
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
              La synchronisation Jolpica remplira la saison {view.seasonYear}.
              En développement, lance <code className="font-mono">npm run db:seed</code>.
            </p>
          </section>
        )}

      <CalendarGroup
        title="Manche en cours"
        description="Séances ouvertes ou en cours de week-end."
        grandsPrix={view.current}
        empty="Aucune manche en cours."
        accent="live"
      />

      {view.upcoming.length > 0 && (
        <CalendarGroup
          title="Manches à venir"
          description="Verrouillage à l'heure locale de chaque séance."
          grandsPrix={view.upcoming}
          empty="Aucune manche à venir."
          accent="muted"
        />
      )}

      {view.past.length > 0 && (
        <CalendarGroup
          title="Manches passées"
          description="Résultats et grilles en lecture seule."
          grandsPrix={view.past}
          empty="Aucune manche passée."
          accent="muted"
        />
      )}
    </div>
  );
}
