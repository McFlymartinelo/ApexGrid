"use client";

import { useState, type ReactNode } from "react";
import {
  ChevronDown,
  CloudRain,
  Flag,
  Gauge,
  Timer,
  Wind,
} from "lucide-react";

import type {
  DriverStintsView,
  PitStopView,
  SessionAnalysisView,
  TyreCompound,
} from "@/lib/race-intelligence/types";

const COMPOUND_META: Record<
  TyreCompound,
  { label: string; short: string; color: string }
> = {
  SOFT: { label: "Tendre", short: "S", color: "#F04438" },
  MEDIUM: { label: "Médium", short: "M", color: "#FBBF24" },
  HARD: { label: "Dur", short: "H", color: "#E5E7EB" },
  INTERMEDIATE: { label: "Inter", short: "I", color: "#34D399" },
  WET: { label: "Pluie", short: "W", color: "#60A5FA" },
};

function formatLapTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(3).padStart(6, "0")}`;
}

function formatDelta(delta: number | null): string {
  if (delta === null) return "—";
  if (delta === 0) return "0";
  return delta > 0 ? `+${delta}` : `${delta}`;
}

function deltaClass(delta: number | null): string {
  if (delta === null || delta === 0) return "text-textMuted";
  return delta > 0 ? "text-emerald-300" : "text-rose-300";
}

type Tab = "strategy" | "times" | "facts";

type PitGroup = {
  code: string;
  teamName: string;
  teamColorHex: string;
  finishPosition: number | null;
  stops: PitStopView[];
};

function buildPitGroups(stops: readonly PitStopView[]): PitGroup[] {
  const groups = new Map<string, PitGroup>();

  for (const stop of stops) {
    const key = stop.externalId ?? `openf1:${stop.driverNumber}`;
    const group = groups.get(key) ?? {
      code: stop.code,
      teamName: stop.teamName,
      teamColorHex: stop.teamColorHex,
      finishPosition: stop.finishPosition,
      stops: [],
    };
    group.stops.push(stop);
    groups.set(key, group);
  }

  return [...groups.values()].sort(
    (a, b) =>
      (a.finishPosition ?? Number.MAX_SAFE_INTEGER) -
        (b.finishPosition ?? Number.MAX_SAFE_INTEGER) ||
      (a.stops[0]?.lap ?? 0) - (b.stops[0]?.lap ?? 0),
  );
}

export function SessionAnalysis({ analysis }: { analysis: SessionAnalysisView }) {
  const [tab, setTab] = useState<Tab>("strategy");

  // Compact by default: the podium for strategy/pit stops, the top 10 for the
  // grid. Everything else stays one click away.
  const visibleStints = analysis.stints.slice(0, 3);
  const hiddenStints = analysis.stints.slice(3);

  const pitGroups = buildPitGroups(analysis.pit?.byDriver ?? []);
  const visiblePitGroups = pitGroups.slice(0, 3);
  const hiddenPitGroups = pitGroups.slice(3);
  const visiblePitStops = visiblePitGroups.reduce(
    (sum, group) => sum + group.stops.length,
    0,
  );
  const hiddenPitStops = Math.max(
    0,
    (analysis.pit?.stops ?? 0) - visiblePitStops,
  );

  const visibleGrid = analysis.gridDelta.slice(0, 10);
  const hiddenGrid = analysis.gridDelta.slice(10);

  return (
    <section className="rounded-2xl border border-borderSubtle bg-surface">
      <div className="flex items-center justify-between gap-2 px-4 pt-3">
        <div>
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-telemetry">
            Analyse de course
          </span>
          <h2 className="mt-0.5 text-sm font-extrabold text-textMain">
            Données OpenF1 & Jolpica
          </h2>
        </div>
        <span className="rounded-md border border-borderSubtle bg-bgMain px-1.5 py-0.5 font-mono text-[9px] text-textMuted">
          {analysis.samples.laps} temps
        </span>
      </div>

      <div
        role="tablist"
        aria-label="Sections de l'analyse"
        className="mx-4 mt-3 grid grid-cols-3 gap-1 rounded-xl border border-borderSubtle bg-bgMain p-1"
      >
        {(
          [
            ["strategy", "Stratégie"],
            ["times", "Chronos"],
            ["facts", "Faits"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`min-h-touch rounded-lg px-1 font-mono text-[9px] font-extrabold transition ${
              tab === value
                ? "bg-surfaceAlt text-textMain"
                : "text-textMuted hover:text-textMain"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="p-4">
        {tab === "strategy" && (
          <div className="space-y-3">
            {analysis.stints.length === 0 ? (
              <Empty text="Relais indisponibles pour cette séance." />
            ) : (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-textMuted">
                    Podium · relais
                  </span>
                  <span className="font-mono text-[9px] text-textMuted">
                    {analysis.stints.length} pilotes
                  </span>
                </div>

                <div className="space-y-2.5">
                  {visibleStints.map((driver) => (
                    <StintRow key={driver.driverNumber} driver={driver} />
                  ))}
                </div>

                {hiddenStints.length > 0 && (
                  <Collapsible
                    summary={`Voir les ${hiddenStints.length} autres pilotes`}
                  >
                    {hiddenStints.map((driver) => (
                      <StintRow key={driver.driverNumber} driver={driver} />
                    ))}
                  </Collapsible>
                )}

                <Legend />
              </>
            )}
          </div>
        )}

        {tab === "times" && (
          <div className="space-y-3">
            <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5">
              <span className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-textMuted">
                <Timer className="h-3 w-3" aria-hidden="true" />
                Meilleur tour
              </span>
              {analysis.fastestLap ? (
                <div className="mt-1 flex items-end justify-between gap-2">
                  <div>
                    <span className="font-mono text-lg font-black tabular-nums text-telemetry">
                      {formatLapTime(analysis.fastestLap.timeSec)}
                    </span>
                    <span className="ml-2 font-mono text-[10px] font-bold text-textMain">
                      {analysis.fastestLap.code}
                    </span>
                  </div>
                  <span className="font-mono text-[9px] text-textMuted">
                    tour {analysis.fastestLap.lap}
                  </span>
                </div>
              ) : (
                <p className="mt-1 text-[10px] text-textMuted">n/d</p>
              )}
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-textMuted">
                  Arrêts aux stands
                </span>
                {analysis.pit && (
                  <span className="font-mono text-[9px] text-textMuted">
                    {analysis.pit.stops} arrêts · {pitGroups.length} pilotes ·
                    meilleur{" "}
                    {analysis.pit.bestSec === null
                      ? "n/d"
                      : `${analysis.pit.bestSec.toFixed(1)} s`}
                  </span>
                )}
              </div>

              {pitGroups.length === 0 ? (
                <Empty text="Aucun arrêt enregistré." />
              ) : (
                <>
                  <div className="mt-1">
                    {visiblePitGroups.map((group) => (
                      <PitGroupRow
                        key={`${group.code}-${group.stops[0]?.lap ?? 0}`}
                        group={group}
                        bestSec={analysis.pit?.bestSec ?? null}
                      />
                    ))}
                  </div>
                  {hiddenPitGroups.length > 0 && (
                    <Collapsible
                      summary={`Voir les ${hiddenPitGroups.length} autres pilotes (${hiddenPitStops} arrêts)`}
                    >
                      {hiddenPitGroups.map((group) => (
                        <PitGroupRow
                          key={`${group.code}-${group.stops[0]?.lap ?? 0}`}
                          group={group}
                          bestSec={analysis.pit?.bestSec ?? null}
                        />
                      ))}
                    </Collapsible>
                  )}
                </>
              )}
            </div>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-textMuted">
                  Grille → arrivée
                </span>
                <span className="font-mono text-[9px] text-textMuted">
                  {analysis.gridDelta.length} pilotes
                </span>
              </div>
              {analysis.gridDelta.length === 0 ? (
                <Empty text="Grille de départ indisponible." />
              ) : (
                <>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {visibleGrid.map((entry) => (
                      <GridChip key={entry.driverExternalId} entry={entry} />
                    ))}
                  </div>
                  {hiddenGrid.length > 0 && (
                    <Collapsible
                      summary={`Voir les ${hiddenGrid.length} autres écarts`}
                    >
                      <div className="flex flex-wrap gap-1.5">
                        {hiddenGrid.map((entry) => (
                          <GridChip
                            key={entry.driverExternalId}
                            entry={entry}
                          />
                        ))}
                      </div>
                    </Collapsible>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {tab === "facts" && (
          <div className="space-y-3">
            {analysis.weather && (
              <div className="grid grid-cols-3 gap-1.5">
                <WeatherTile
                  icon={
                    <Gauge
                      className="mx-auto h-4 w-4 text-amber-300"
                      aria-hidden="true"
                    />
                  }
                  value={
                    analysis.weather.airTempC === null
                      ? "n/d"
                      : `${Math.round(analysis.weather.airTempC)}°`
                  }
                  label="Air"
                />
                <WeatherTile
                  icon={
                    <CloudRain
                      className="mx-auto h-4 w-4 text-sky-400"
                      aria-hidden="true"
                    />
                  }
                  value={
                    analysis.weather.rainfallPct === null
                      ? "n/d"
                      : `${analysis.weather.rainfallPct}%`
                  }
                  label="Pluie"
                />
                <WeatherTile
                  icon={
                    <Wind
                      className="mx-auto h-4 w-4 text-teal-300"
                      aria-hidden="true"
                    />
                  }
                  value={
                    analysis.weather.windKph === null
                      ? "n/d"
                      : `${Math.round(analysis.weather.windKph)}`
                  }
                  label="km/h"
                />
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              {analysis.raceControl && (
                <>
                  <Chip
                    label="Safety Car"
                    value={analysis.raceControl.safetyCars}
                    tone="amber"
                  />
                  <Chip
                    label="VSC"
                    value={analysis.raceControl.vsc}
                    tone="muted"
                  />
                  <Chip
                    label="Drapeau rouge"
                    value={analysis.raceControl.redFlags}
                    tone="rose"
                  />
                </>
              )}
              {analysis.overtakes !== null && (
                <Chip
                  label="Dépassements"
                  value={analysis.overtakes}
                  tone="teal"
                />
              )}
              {analysis.pit && (
                <Chip
                  label="Arrêts"
                  value={analysis.pit.stops}
                  tone="muted"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-lg border border-borderSubtle bg-bgMain px-2.5 py-2 text-[9px] text-textMuted">
              <span className="flex items-center gap-1.5">
                <Flag className="h-3 w-3" aria-hidden="true" />
                Analyse issue des données officielles
              </span>
              <span className="font-mono">
                {analysis.samples.stints} relais · {analysis.samples.pit} arrêts
              </span>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function StintRow({ driver }: { driver: DriverStintsView }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5 font-mono text-[10px] font-extrabold text-textMain">
          <span
            className="h-3 w-[3px] shrink-0 rounded-full"
            style={{ backgroundColor: driver.teamColorHex }}
            aria-hidden="true"
          />
          <span className="shrink-0">{driver.code}</span>
          <span className="truncate text-[9px] font-medium text-textMuted">
            {driver.teamName}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[9px] text-textMuted">
          {driver.segments.map((segment) => segment.laps).join(" · ")} tours
        </span>
      </div>
      <div className="flex h-4 gap-px overflow-hidden rounded">
        {driver.segments.map((segment) => {
          const meta = COMPOUND_META[segment.compound];
          return (
            <span
              key={`${driver.driverNumber}-${segment.stintNumber}`}
              title={`${meta.label} · ${segment.laps} tours`}
              className="grid min-w-0 place-items-center font-mono text-[7px] font-extrabold text-bgMain"
              style={{
                flex: Math.max(segment.laps, 1),
                backgroundColor: meta.color,
              }}
            >
              {meta.short}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function PitGroupRow({
  group,
  bestSec,
}: {
  group: PitGroup;
  bestSec: number | null;
}) {
  return (
    <div className="border-t border-borderSubtle py-1.5 first:border-t-0">
      <div className="flex items-center gap-2 text-[10px]">
        <span
          className="h-2.5 w-[3px] shrink-0 rounded-full"
          style={{ backgroundColor: group.teamColorHex }}
          aria-hidden="true"
        />
        <span className="w-9 shrink-0 font-mono font-extrabold text-textMain">
          {group.code}
        </span>
        <span className="min-w-0 flex-1 truncate text-[9px] text-textMuted">
          {group.teamName}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap gap-1 pl-4">
        {group.stops.map((stop) => {
          const isBest =
            stop.durationSec !== null &&
            bestSec !== null &&
            stop.durationSec === bestSec;
          return (
            <span
              key={`${stop.driverNumber}-${stop.lap}`}
              className={`rounded border px-1.5 py-0.5 font-mono text-[9px] ${
                isBest
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-borderSubtle bg-bgMain text-textMain"
              }`}
            >
              T{stop.lap} ·{" "}
              {stop.durationSec === null
                ? "n/d"
                : `${stop.durationSec.toFixed(1)} s`}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function GridChip({
  entry,
}: {
  entry: SessionAnalysisView["gridDelta"][number];
}) {
  return (
    <span
      className="flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-bgMain px-2 py-1 font-mono text-[9px]"
      title={`Grille P${entry.grid} · arrivée ${
        entry.finish === null ? "—" : `P${entry.finish}`
      }`}
    >
      <span
        className="h-2 w-[3px] rounded-full"
        style={{ backgroundColor: entry.teamColorHex }}
        aria-hidden="true"
      />
      <strong className="text-textMain">{entry.code}</strong>
      <span className={deltaClass(entry.delta)}>
        {formatDelta(entry.delta)}
      </span>
    </span>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-2 border-t border-borderSubtle pt-2">
      {Object.entries(COMPOUND_META).map(([compound, meta]) => (
        <span
          key={compound}
          className="flex items-center gap-1 font-mono text-[8px] text-textMuted"
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: meta.color }}
            aria-hidden="true"
          />
          {meta.label}
        </span>
      ))}
    </div>
  );
}

function Collapsible({
  summary,
  children,
}: {
  summary: string;
  children: ReactNode;
}) {
  return (
    <details className="group mt-2">
      <summary className="flex min-h-touch cursor-pointer list-none items-center justify-center gap-1.5 rounded-lg border border-dashed border-borderSubtle bg-bgMain/60 px-2 py-2 font-mono text-[9px] font-bold text-textMuted transition hover:text-textMain">
        {summary}
        <ChevronDown
          className="h-3 w-3 transition group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

function WeatherTile({
  icon,
  value,
  label,
}: {
  icon: ReactNode;
  value: string;
  label: string;
}) {
  return (
    <div className="rounded-xl border border-borderSubtle bg-bgMain px-2 py-2 text-center">
      {icon}
      <span className="mt-1 block font-mono text-sm font-black tabular-nums text-textMain">
        {value}
      </span>
      <span className="block font-mono text-[8px] uppercase text-textMuted">
        {label}
      </span>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed border-borderSubtle bg-bgMain/60 px-3 py-3 text-[10px] text-textMuted">
      {text}
    </p>
  );
}

function Chip({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "amber" | "rose" | "teal" | "muted";
}) {
  const classes = {
    amber: "border-amber-500/25 bg-amber-500/10 text-amber-200",
    rose: "border-rose-500/25 bg-rose-500/10 text-rose-200",
    teal: "border-telemetry/25 bg-telemetry/10 text-teal-200",
    muted: "border-borderSubtle bg-bgMain text-textMuted",
  }[tone];

  return (
    <span
      className={`flex items-baseline gap-1 rounded-lg border px-2 py-1 font-mono text-[9px] ${classes}`}
    >
      <strong className="text-[10px]">{value}</strong>
      {label}
    </span>
  );
}
