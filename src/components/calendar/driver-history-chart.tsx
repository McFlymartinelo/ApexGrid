"use client";

import { useState } from "react";
import { Trophy } from "lucide-react";

import type { DriverSeasonRow } from "./driver-types";

function formatPoints(value: string): string {
  const points = Number.parseFloat(value);
  if (!Number.isFinite(points)) return value;
  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(points);
}

/**
 * Compact career sparkline: one bar per season, proportional to points.
 * Title-winning seasons are gold, the current season keeps the team colour.
 */
export function DriverHistoryChart({
  rows,
  seasonYear,
  onSelectYear,
}: {
  rows: DriverSeasonRow[];
  seasonYear: number;
  /** When set, clicking a bar opens that season. */
  onSelectYear?: (seasonYear: number) => void;
}) {
  const [activeYear, setActiveYear] = useState<number | null>(null);

  if (rows.length === 0) return null;

  const chronological = [...rows].sort(
    (a, b) => a.seasonYear - b.seasonYear,
  );
  const current =
    chronological.find((row) => row.seasonYear === seasonYear) ??
    chronological[chronological.length - 1]!;
  const active =
    chronological.find((row) => row.seasonYear === activeYear) ?? current;

  const maxPoints = Math.max(
    ...chronological.map((row) => Number.parseFloat(row.points) || 0),
    1,
  );

  return (
    <section className="rounded-2xl border border-borderSubtle bg-bgMain p-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-[10px] font-extrabold uppercase tracking-[0.1em] text-textMain">
          Points par saison
        </h4>
        <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.08em] text-textMuted">
          <Trophy className="h-2.5 w-2.5 text-amber-300" aria-hidden="true" />
          titre
        </span>
      </div>

      <div
        className="mt-2 flex min-h-[38px] flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-borderSubtle bg-surface/70 px-2.5 py-1.5 text-[10px] text-textMuted"
        aria-live="polite"
      >
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: active.teamColorHex }}
        />
        <span className="font-mono text-[11px] font-extrabold text-textMain">
          {active.seasonYear}
        </span>
        <span className="min-w-0 max-w-[45%] truncate">{active.teamName}</span>
        <span className="font-mono font-extrabold text-textMain">
          P{active.position}
        </span>
        <span className="font-mono font-extrabold text-telemetry">
          {formatPoints(active.points)} pts
        </span>
        <span>
          {active.wins} victoire{active.wins === 1 ? "" : "s"}
        </span>
        {active.position === 1 && (
          <span className="flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-[0.06em] text-amber-300">
            <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
            Titre
          </span>
        )}
      </div>

      <div className="mt-2 flex h-24 items-end gap-0.5 overflow-x-auto pb-1 sm:gap-1">
        {chronological.map((row) => {
          const points = Number.parseFloat(row.points) || 0;
          const height = Math.max(4, Math.round((points / maxPoints) * 52));
          const champion = row.position === 1;
          const isCurrent = row.seasonYear === seasonYear;

          return (
            <button
              key={row.seasonYear}
              type="button"
              onMouseEnter={() => setActiveYear(row.seasonYear)}
              onMouseLeave={() => setActiveYear(null)}
              onFocus={() => setActiveYear(row.seasonYear)}
              onBlur={() => setActiveYear(null)}
              onClick={() => {
                setActiveYear(row.seasonYear);
                onSelectYear?.(row.seasonYear);
              }}
              className={`group flex min-w-[12px] flex-1 flex-col items-center justify-end gap-0.5 focus-visible:outline-none sm:min-w-[15px] ${
                onSelectYear ? "cursor-pointer" : "cursor-default"
              }`}
              title={`${row.seasonYear} · P${row.position} · ${points} pts · ${row.wins} victoire${row.wins === 1 ? "" : "s"}${
                onSelectYear ? " · ouvrir la saison" : ""
              }`}
              aria-label={`${row.seasonYear} : P${row.position}, ${formatPoints(row.points)} points, ${row.wins} victoire${row.wins === 1 ? "" : "s"}${
                onSelectYear ? ". Ouvrir la saison." : ""
              }`}
            >
              <Trophy
                className={`h-2.5 w-2.5 shrink-0 ${
                  champion ? "text-amber-300" : "invisible"
                }`}
                aria-hidden="true"
              />
              <span
                className="w-full origin-bottom rounded-t-[3px] transition-all group-hover:opacity-100 group-focus-visible:opacity-100"
                style={{
                  height,
                  backgroundColor: champion ? "#FBBF24" : row.teamColorHex,
                  opacity: isCurrent || active.seasonYear === row.seasonYear ? 1 : 0.72,
                  boxShadow:
                    isCurrent || active.seasonYear === row.seasonYear
                      ? "0 0 10px rgba(0, 210, 190, 0.35)"
                      : undefined,
                }}
              />
              <span
                className={`font-mono text-[7px] leading-none sm:text-[8px] ${
                  isCurrent
                    ? "font-bold text-telemetry"
                    : "text-textMuted"
                }`}
              >
                {String(row.seasonYear).slice(2)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
