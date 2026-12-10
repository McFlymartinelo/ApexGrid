"use client";

import { useState } from "react";
import {
  CalendarDays,
  Flag,
  Trophy,
  Users,
} from "lucide-react";

import type {
  CalendarView,
  ConstructorStandingView,
  DriverStandingView,
} from "@/lib/calendar-types";

import { DriverAvatar } from "@/components/ui/driver-avatar";
import { TeamLogo } from "@/components/ui/team-logo";

import { CalendarTimeline } from "./calendar-timeline";

type SeasonTab = "calendar" | "drivers" | "constructors";

const TABS: readonly {
  id: SeasonTab;
  label: string;
  icon: typeof CalendarDays;
}[] = [
  { id: "calendar", label: "Calendrier", icon: CalendarDays },
  { id: "drivers", label: "Pilotes", icon: Flag },
  { id: "constructors", label: "Constructeurs", icon: Users },
];

function formatPoints(value: string): string {
  const points = Number.parseFloat(value);
  if (!Number.isFinite(points)) return value;
  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(points);
}

function StandingsEmpty({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <section className="rounded-2xl border border-dashed border-borderSubtle bg-surface/50 px-4 py-6 text-center">
      <Trophy className="mx-auto h-6 w-6 text-textMuted" aria-hidden="true" />
      <h2 className="mt-2 text-sm font-extrabold text-textMain">{title}</h2>
      <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-textMuted">
        {description}
      </p>
    </section>
  );
}

function DriverStandings({ rows }: { rows: DriverStandingView[] }) {
  if (rows.length === 0) {
    return (
      <StandingsEmpty
        title="Classement pilotes indisponible"
        description="La synchronisation Jolpica alimentera ce classement après la première manche."
      />
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-borderSubtle px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-textMain">
          <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
          Championnat pilotes
        </h2>
        <span className="font-mono text-[11px] text-textMuted">
          {rows.length} pilotes
        </span>
      </div>
      <ul className="divide-y divide-borderSubtle">
        {rows.map((entry) => (
          <li
            key={entry.driverExternalId}
            className="flex items-center gap-3 px-3.5 py-2.5"
          >
            <span className="w-6 shrink-0 text-right font-mono text-xs font-black text-textMuted">
              {entry.position}
            </span>
            <DriverAvatar
              code={entry.code}
              headshotUrl={entry.headshotUrl}
              teamColorHex={entry.teamColorHex}
              size={32}
            />
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline gap-1.5">
                <strong className="font-mono text-xs font-black text-textMain">
                  {entry.code}
                </strong>
                <span className="truncate text-[11px] text-textMuted">
                  {entry.fullName}
                </span>
              </span>
              <span className="mt-0.5 block truncate text-[11px] text-textMuted">
                {entry.teamName}
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-mono text-xs font-extrabold text-telemetry">
                {formatPoints(entry.points)}
              </span>
              <span className="mt-0.5 block font-mono text-[11px] text-textMuted">
                {entry.wins} victoire{entry.wins === 1 ? "" : "s"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ConstructorStandings({
  rows,
  seasonYear,
}: {
  rows: ConstructorStandingView[];
  seasonYear: number;
}) {
  if (rows.length === 0) {
    return (
      <StandingsEmpty
        title="Classement constructeurs indisponible"
        description="La synchronisation Jolpica alimentera ce classement après la première manche."
      />
    );
  }

  return (
    <section className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-borderSubtle px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-textMain">
          <Users className="h-4 w-4 text-amber-300" aria-hidden="true" />
          Championnat constructeurs
        </h2>
        <span className="font-mono text-[11px] text-textMuted">
          {rows.length} écuries
        </span>
      </div>
      <ul className="divide-y divide-borderSubtle">
        {rows.map((entry) => (
          <li
            key={entry.teamName}
            className="flex items-center gap-3 px-3.5 py-2.5"
          >
            <span className="w-6 shrink-0 text-right font-mono text-xs font-black text-textMuted">
              {entry.position}
            </span>
            <TeamLogo
              teamName={entry.teamName}
              seasonYear={seasonYear}
              teamColorHex={entry.teamColorHex}
              size={26}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-extrabold text-textMain">
                {entry.teamName}
              </span>
              <span className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-bgMain">
                <span
                  aria-hidden="true"
                  className="block h-full w-full rounded-full"
                  style={{ backgroundColor: entry.teamColorHex }}
                />
              </span>
            </span>
            <span className="shrink-0 text-right">
              <span className="block font-mono text-xs font-extrabold text-telemetry">
                {formatPoints(entry.points)}
              </span>
              <span className="mt-0.5 block font-mono text-[11px] text-textMuted">
                {entry.wins} victoire{entry.wins === 1 ? "" : "s"}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SeasonView({ view }: { view: CalendarView }) {
  const [tab, setTab] = useState<SeasonTab>("calendar");

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="Vues de la saison"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-borderSubtle bg-surface p-1"
      >
        {TABS.map((entry) => {
          const Icon = entry.icon;
          const active = tab === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(entry.id)}
              className={`flex min-h-touch items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-extrabold transition ${
                active
                  ? "bg-racingRed text-white"
                  : "text-textMuted hover:bg-surfaceAlt hover:text-textMain"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span className="truncate">{entry.label}</span>
            </button>
          );
        })}
      </div>

      {tab === "calendar" && <CalendarTimeline view={view} />}

      {tab === "drivers" && (
        <div className="space-y-3">
          <p className="rounded-xl border border-borderSubtle bg-surface px-3.5 py-2 text-[11px] text-textMuted">
            Classement officiel après{" "}
            {view.standings.round !== null
              ? `la manche ${view.standings.round}`
              : "la dernière manche"}
            .
          </p>
          <DriverStandings rows={view.standings.drivers} />
        </div>
      )}

      {tab === "constructors" && (
        <div className="space-y-3">
          <p className="rounded-xl border border-borderSubtle bg-surface px-3.5 py-2 text-[11px] text-textMuted">
            Classement officiel après{" "}
            {view.standings.round !== null
              ? `la manche ${view.standings.round}`
              : "la dernière manche"}
            .
          </p>
          <ConstructorStandings
            rows={view.standings.constructors}
            seasonYear={view.seasonYear}
          />
        </div>
      )}
    </div>
  );
}
