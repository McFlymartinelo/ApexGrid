"use client";

import { useEffect, useState } from "react";
import {
  CalendarDays,
  Flag,
  Users,
} from "lucide-react";

import type { CalendarView } from "@/lib/calendar-types";

import { CalendarTimeline } from "./calendar-timeline";
import { ConstructorCards } from "./constructor-cards";
import { DriverCards } from "./driver-cards";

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

export function SeasonView({
  view,
  initialDriverId,
  favoriteDriver,
  favoriteTeam,
}: {
  view: CalendarView;
  initialDriverId?: string | null;
  favoriteDriver?: string | null;
  favoriteTeam?: string | null;
}) {
  const [tab, setTab] = useState<SeasonTab>(
    initialDriverId ? "drivers" : "calendar",
  );

  useEffect(() => {
    if (initialDriverId) setTab("drivers");
  }, [initialDriverId]);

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
        <DriverCards
          drivers={view.standings.drivers}
          seasonYear={view.seasonYear}
          round={view.standings.round}
          initialDriverId={initialDriverId}
          favoriteDriver={favoriteDriver}
          seasonComplete={
            view.standings.round !== null &&
            view.standings.round >= view.totalRounds
          }
        />
      )}

      {tab === "constructors" &&
        (view.standings.constructors.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-borderSubtle bg-surface/50 px-4 py-6 text-center">
            <Users
              className="mx-auto h-6 w-6 text-textMuted"
              aria-hidden="true"
            />
            <h2 className="mt-2 text-sm font-extrabold text-textMain">
              Classement constructeurs indisponible
            </h2>
            <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-textMuted">
              La synchronisation Jolpica alimentera ce classement après la
              première manche.
            </p>
          </section>
        ) : (
          <ConstructorCards
            constructors={view.standings.constructors}
            drivers={view.standings.drivers}
            seasonYear={view.seasonYear}
            round={view.standings.round}
            favoriteTeam={favoriteTeam}
            seasonComplete={
              view.standings.round !== null &&
              view.standings.round >= view.totalRounds
            }
          />
        ))}
    </div>
  );
}
