import {
  ChevronDown,
  CloudRain,
  Flag,
  Gauge,
  Thermometer,
  Trophy,
  Wind,
} from "lucide-react";

import type { CircuitInsightsView } from "@/lib/weekend-types";
import type { CircuitBriefingView, TyreCompound } from "@/lib/race-intelligence/types";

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

function formatTemp(value: number | null): string {
  return value === null ? "n/d" : `${Math.round(value)}°`;
}

function formatDecimal(value: number | null, unit = ""): string {
  if (value === null) return "n/d";
  return `${new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 1,
  }).format(value)}${unit}`;
}

export function CircuitBriefing({
  briefing,
  insights,
}: {
  briefing: CircuitBriefingView | null;
  insights: CircuitInsightsView;
}) {
  const hasWinners = insights.lastWinners.length > 0;
  if (!briefing && !hasWinners && insights.safetyCarRatePct === null) {
    return null;
  }

  const tyres = briefing?.tyres ?? [];
  const maxTyreLaps = Math.max(...tyres.map((tyre) => tyre.avgLaps), 1);
  const weather = briefing?.weather ?? null;

  return (
    <section className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
      <details open className="group">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-racingRedLight">
              Briefing course
            </span>
            <h2 className="mt-0.5 text-sm font-extrabold text-textMain">
              Profil du circuit
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {briefing && (
              <span className="rounded-md border border-telemetry/30 bg-telemetry/10 px-1.5 py-0.5 font-mono text-[9px] font-extrabold text-telemetry">
                {briefing.editions} édition{briefing.editions > 1 ? "s" : ""}
              </span>
            )}
            <ChevronDown
              className="h-4 w-4 text-textMuted transition group-open:rotate-180"
              aria-hidden="true"
            />
          </div>
        </summary>

        <div className="space-y-3 border-t border-borderSubtle px-4 pb-4 pt-3">
          {weather && (
            <div className="grid grid-cols-3 gap-1.5">
              <div className="rounded-xl border border-borderSubtle bg-bgMain px-2 py-2 text-center">
                <Thermometer
                  className="mx-auto h-4 w-4 text-amber-300"
                  aria-hidden="true"
                />
                <span className="mt-1 block font-mono text-base font-black tabular-nums text-textMain">
                  {formatTemp(weather.airTempC)}
                </span>
                <span className="block font-mono text-[8px] uppercase tracking-[0.1em] text-textMuted">
                  Air
                </span>
              </div>
              <div className="rounded-xl border border-borderSubtle bg-bgMain px-2 py-2 text-center">
                <Gauge
                  className="mx-auto h-4 w-4 text-racingRedLight"
                  aria-hidden="true"
                />
                <span className="mt-1 block font-mono text-base font-black tabular-nums text-textMain">
                  {formatTemp(weather.trackTempC)}
                </span>
                <span className="block font-mono text-[8px] uppercase tracking-[0.1em] text-textMuted">
                  Piste
                </span>
              </div>
              <div className="rounded-xl border border-borderSubtle bg-bgMain px-2 py-2 text-center">
                <CloudRain
                  className="mx-auto h-4 w-4 text-sky-400"
                  aria-hidden="true"
                />
                <span className="mt-1 block font-mono text-base font-black tabular-nums text-textMain">
                  {weather.rainfallPct === null
                    ? "n/d"
                    : `${weather.rainfallPct}%`}
                </span>
                <span className="block font-mono text-[8px] uppercase tracking-[0.1em] text-textMuted">
                  Pluie
                </span>
              </div>
            </div>
          )}

          {weather?.windKph !== null && weather?.windKph !== undefined && (
            <p className="flex items-center justify-between gap-2 text-[10px] text-textMuted">
              <span className="flex items-center gap-1.5">
                <Wind className="h-3 w-3" aria-hidden="true" />
                Vent {formatDecimal(weather.windKph, " km/h")}
              </span>
              <span className="font-mono font-bold text-telemetry">
                {weather.rainfallPct === 0 ? "SEC" : "MIXTE"}
              </span>
            </p>
          )}

          {tyres.length > 0 && (
            <div>
              <span className="font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-textMuted">
                Stratégie pneus · moyenne
              </span>
              <div className="mt-1.5 space-y-1.5">
                {tyres.map((tyre) => {
                  const meta = COMPOUND_META[tyre.compound];
                  return (
                    <div key={tyre.compound} className="flex items-center gap-2">
                      <span
                        className="w-3 text-center font-mono text-[9px] font-extrabold"
                        style={{ color: meta.color }}
                      >
                        {meta.short}
                      </span>
                      <div className="h-3 flex-1 overflow-hidden rounded bg-white/5">
                        <div
                          className="h-full rounded"
                          style={{
                            width: `${Math.max(
                              8,
                              (tyre.avgLaps / maxTyreLaps) * 100,
                            )}%`,
                            backgroundColor: meta.color,
                          }}
                        />
                      </div>
                      <span className="w-12 text-right font-mono text-[9px] text-textMuted">
                        {formatDecimal(tyre.avgLaps)} tr.
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-1.5">
            {insights.safetyCarRatePct !== null && (
              <span className="flex items-baseline gap-1 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2 py-1 font-mono text-[9px] text-amber-200">
                <strong className="text-[10px]">
                  {insights.safetyCarRatePct} %
                </strong>
                Safety Car
              </span>
            )}
            {briefing?.overtakesPerRace !== null &&
              briefing?.overtakesPerRace !== undefined && (
                <span className="flex items-baseline gap-1 rounded-lg border border-telemetry/25 bg-telemetry/10 px-2 py-1 font-mono text-[9px] text-teal-200">
                  <strong className="text-[10px]">
                    {formatDecimal(briefing.overtakesPerRace)}
                  </strong>
                  dépassements / course
                </span>
              )}
            {briefing?.pitStopsPerDriver !== null &&
              briefing?.pitStopsPerDriver !== undefined && (
                <span className="flex items-baseline gap-1 rounded-lg border border-borderSubtle bg-bgMain px-2 py-1 font-mono text-[9px] text-textMuted">
                  <strong className="text-[10px] text-textMain">
                    {formatDecimal(briefing.pitStopsPerDriver)}
                  </strong>
                  arrêts / pilote
                </span>
              )}
          </div>

          {hasWinners && (
            <div className="border-t border-borderSubtle pt-2.5">
              <span className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-textMuted">
                <Trophy className="h-3 w-3" aria-hidden="true" />
                Derniers vainqueurs
              </span>
              <ul className="mt-1.5 space-y-1">
                {insights.lastWinners.map((winner) => (
                  <li
                    key={`${winner.year}-${winner.round ?? 0}`}
                    className="flex items-center gap-2 text-[10px]"
                  >
                    <span className="w-8 shrink-0 font-mono text-[9px] text-textMuted">
                      {winner.year}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-bold text-textMain">
                      {winner.driverName}
                    </span>
                    <span className="shrink-0 text-[9px] text-textMuted">
                      {winner.teamName ?? "n/d"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {insights.gridPenalties.length > 0 && (
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-2">
              <span className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-amber-200">
                <Flag className="h-3 w-3" aria-hidden="true" />
                Pénalités connues
              </span>
              <p className="mt-1 text-[10px] leading-relaxed text-amber-100/90">
                {insights.gridPenalties
                  .map((penalty) => penalty.label)
                  .join(" · ")}
              </p>
            </div>
          )}

          <p className="text-[9px] leading-relaxed text-textMuted">
            Agrégat des dernières éditions du circuit. Sources : OpenF1
            historique (météo, pneus, dépassements) et Jolpica (vainqueurs).
          </p>
        </div>
      </details>
    </section>
  );
}
