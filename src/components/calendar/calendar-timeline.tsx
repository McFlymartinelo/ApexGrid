import Link from "next/link";
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Flag,
  Gauge,
  MapPin,
  Timer,
  Trophy,
} from "lucide-react";

import { Countdown } from "@/components/grid/countdown";
import { LocalTime } from "@/components/grid/local-time";
import { STATUS_DOT_CLASSES, StatusBadge } from "@/components/grid/status-badge";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { CountryFlag } from "@/components/ui/country-flag";
import { HeroStat } from "@/components/ui/hero-stat";
import type { CalendarGrandPrixView, CalendarView } from "@/lib/calendar-types";
import { SESSION_STATUS_LABELS } from "@/lib/session-messages";
import { circuitMediaFor } from "@/lib/circuit-media";
import { countryIso } from "@/lib/country-flags";

import { CircuitMap } from "./circuit-map";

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
          className="flex items-center gap-1 rounded-full border border-borderSubtle bg-bgMain py-0.5 pl-0.5 pr-1.5"
        >
          <DriverAvatar
            code={entry.code}
            headshotUrl={entry.headshotUrl}
            teamColorHex={entry.teamColorHex}
            size={20}
          />
          <span className="font-mono text-[10px] text-textMuted">
            P{entry.position}
          </span>
          <strong className="font-mono text-[11px] text-textMain">
            {entry.code}
          </strong>
        </span>
      ))}
    </div>
  );
}

function GrandPrixCard({
  grandPrix,
  seasonYear,
  totalRounds,
  showCountdown,
}: {
  grandPrix: CalendarGrandPrixView;
  seasonYear: number;
  totalRounds: number;
  showCountdown: boolean;
}) {
  const media = circuitMediaFor(grandPrix.circuitExternalId);
  const pointsLabel =
    grandPrix.points === null
      ? null
      : grandPrix.points === 0
        ? "0 pt"
        : `+${grandPrix.points} pts`;

  return (
    <article className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
      {/* Circuit hero: official F1 track map blended over a dark gradient. */}
      <div className="relative h-40 overflow-hidden border-b border-borderSubtle bg-[#070a0e] sm:h-44">
        <CircuitMap
          circuitId={grandPrix.circuitExternalId}
          seasonYear={seasonYear}
          className="p-2 opacity-90 sm:p-3"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-surface/35 to-transparent" />

        <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <span className="rounded-lg border border-racingRed/30 bg-racingRed/15 px-2 py-1 font-mono text-[11px] font-black text-racingRedLight backdrop-blur-sm">
            Manche {grandPrix.round} / {totalRounds}
          </span>
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <StatusBadge status={grandPrix.status} />
            {pointsLabel && (
              <span className="flex items-center gap-1 rounded-full border border-telemetry/30 bg-telemetry/10 px-2 py-1 font-mono text-[11px] font-bold text-telemetry backdrop-blur-sm">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {pointsLabel}
                {grandPrix.provisional && (
                  <span className="font-normal text-telemetry/80">
                    provisoire
                  </span>
                )}
              </span>
            )}
          </div>
        </div>

        <div className="absolute inset-x-0 bottom-0 p-3">
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[10px] uppercase tracking-[0.12em] text-textMuted">
            <CountryFlag
              iso={countryIso(grandPrix.country)}
              label={grandPrix.country}
              size={18}
            />
            {grandPrix.country}
            <span aria-hidden="true" className="text-textMuted/60">
              ·
            </span>
            <span className="normal-case tracking-normal">
              du <LocalTime iso={grandPrix.firstSessionAtUtc} mode="numeric" />{" "}
              au <LocalTime iso={grandPrix.lastSessionAtUtc} mode="numeric" />
            </span>
          </p>
          <h3 className="mt-0.5 text-base font-extrabold text-white sm:text-lg">
            {grandPrix.name}
          </h3>
          <p className="mt-0.5 flex items-center gap-1 text-[11px] leading-snug text-textMuted">
            <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="min-w-0 truncate">{grandPrix.circuitName}</span>
          </p>
        </div>
      </div>

      {media && (
        <div className="grid grid-cols-3 gap-1.5 border-b border-borderSubtle p-2 sm:grid-cols-2 sm:gap-2 sm:p-3 lg:grid-cols-3">
          <HeroStat
            tone="telemetry"
            icon={<Gauge className="h-4 w-4" aria-hidden="true" />}
            label="Circuit"
            value={media.lengthKm}
            unit="km"
            badge={`${media.laps} tours`}
          />
          <HeroStat
            tone="violet"
            icon={<Timer className="h-4 w-4" aria-hidden="true" />}
            label="Record du tour"
            value={media.fastestLap}
          />
          <HeroStat
            tone="neutral"
            icon={<Flag className="h-4 w-4" aria-hidden="true" />}
            label="1er GP"
            value={String(media.firstGrandPrix)}
            className="sm:col-span-2 lg:col-span-1"
          />
        </div>
      )}

      {showCountdown && (
        <div className="flex items-center justify-end border-b border-borderSubtle px-3 py-2">
          <span className="flex items-center gap-1.5 rounded-full border border-telemetry/30 bg-telemetry/10 px-2 py-0.5 font-mono text-[10px] text-telemetry">
            Week-end dans
            <Countdown
              targetIso={grandPrix.firstSessionAtUtc}
              className="font-bold text-textMain"
            />
          </span>
        </div>
      )}

      <div
        className="grid gap-2 p-3"
        style={{
          gridTemplateColumns: `repeat(${Math.max(grandPrix.sessions.length, 1)}, minmax(0, 1fr))`,
        }}
      >
        {grandPrix.sessions.map((session) => (
          <Link
            key={session.id}
            href={`/grid?gp=${grandPrix.id}&session=${session.type}`}
            title={`${session.label} · ${SESSION_STATUS_LABELS[session.status]}`}
            className={`min-h-touch rounded-xl border p-2.5 transition ${
              session.canPredict
                ? "border-telemetry/30 bg-telemetry/5 hover:border-telemetry/60"
                : "border-borderSubtle bg-bgMain hover:border-gray-600"
            }`}
          >
            <span className="flex items-center justify-between gap-1">
              <span className="truncate font-mono text-[9px] uppercase tracking-[0.08em] text-textMuted">
                {SESSION_STATUS_LABELS[session.status]}
              </span>
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${STATUS_DOT_CLASSES[session.status]}`}
              />
            </span>
            <span className="mt-1 block truncate text-[11px] font-extrabold text-textMain">
              {session.label}
            </span>
            <LocalTime
              iso={session.startsAtUtc}
              className="mt-1 block font-mono text-sm font-black text-textMain"
            />
            <LocalTime
              iso={session.startsAtUtc}
              mode="date"
              className="mt-0.5 block font-mono text-[10px] text-textMuted"
            />
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-borderSubtle px-3 py-2.5">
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
  seasonYear,
  totalRounds,
  showCountdown = false,
}: {
  title: string;
  description: string;
  grandsPrix: CalendarGrandPrixView[];
  empty: string;
  accent: "muted" | "live";
  seasonYear: number;
  totalRounds: number;
  showCountdown?: boolean;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-end justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-textMain">
            {accent === "live" ? (
              <span className="h-2 w-2 rounded-full bg-telemetry shadow-[0_0_10px_#00D2BE]" />
            ) : (
              <CalendarDays
                className="h-4 w-4 text-textMuted"
                aria-hidden="true"
              />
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
            <GrandPrixCard
              key={grandPrix.id}
              grandPrix={grandPrix}
              seasonYear={seasonYear}
              totalRounds={totalRounds}
              showCountdown={showCountdown}
            />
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
              Le programme de la saison {view.seasonYear} arrive bientôt.
            </p>
          </section>
        )}

      <CalendarGroup
        title="Manche en cours"
        description="Séances ouvertes ou en cours de week-end."
        grandsPrix={view.current}
        empty="Aucune manche en cours."
        accent="live"
        seasonYear={view.seasonYear}
        totalRounds={view.totalRounds}
      />

      {view.upcoming.length > 0 && (
        <CalendarGroup
          title="Manches à venir"
          description="Verrouillage à l'heure locale de chaque séance."
          grandsPrix={view.upcoming}
          empty="Aucune manche à venir."
          accent="muted"
          seasonYear={view.seasonYear}
          totalRounds={view.totalRounds}
          showCountdown
        />
      )}

      {view.past.length > 0 && (
        <CalendarGroup
          title="Manches passées"
          description="Résultats et grilles en lecture seule."
          grandsPrix={view.past}
          empty="Aucune manche passée."
          accent="muted"
          seasonYear={view.seasonYear}
          totalRounds={view.totalRounds}
        />
      )}
    </div>
  );
}
