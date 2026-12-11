"use client";

import { useEffect, useRef } from "react";
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  Crown,
  Trophy,
  X,
} from "lucide-react";

import {
  driverNationalityIso,
  driverNationalityLabel,
} from "@/lib/driver-nationality";
import type { SeasonSummary } from "@/lib/season-summary";
import { historicalTeamLogoUrl } from "@/lib/team-media";

import { CountryFlag } from "@/components/ui/country-flag";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { TeamLogo } from "@/components/ui/team-logo";

export type SeasonFocus = {
  kind: "driver" | "constructor";
  name: string;
  /** Team name for a driver focus; unused for a constructor focus. */
  teamName?: string;
  color: string;
  position: number;
  points: string;
  wins: number;
};

function formatPoints(value: string): string {
  const points = Number.parseFloat(value);
  if (!Number.isFinite(points)) return value;
  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(points);
}

function positionBadge(position: number): string {
  if (position === 1) return "bg-amber-300 text-black border-amber-300";
  if (position === 2) return "bg-slate-300 text-black border-slate-300";
  if (position === 3) return "bg-amber-600 text-black border-amber-500";
  return "border-borderSubtle bg-black/30 text-textMuted";
}

/**
 * Read-only season sheet opened from a driver or constructor history: final
 * standings, both champions and the focused driver/team line.
 */
export function SeasonDetail({
  focusYear,
  activeSeasonYear,
  seasonComplete,
  focus,
  highlightKey,
  summary,
  loading,
  error,
  onBack,
  onClose,
}: {
  focusYear: number;
  activeSeasonYear: number;
  seasonComplete: boolean;
  focus: SeasonFocus;
  /** Driver id / team name highlighted in the top-3 lists. */
  highlightKey?: string;
  summary?: SeasonSummary;
  loading: boolean;
  error?: string;
  onBack: () => void;
  onClose: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  const inProgress = focusYear === activeSeasonYear && !seasonComplete;
  const round = summary?.round ?? null;
  const championDriver =
    summary?.drivers.find((driver) => driver.position === 1) ?? null;
  const championTeam =
    summary?.constructors.find((entry) => entry.position === 1) ?? null;
  const championIso = championDriver
    ? driverNationalityIso(championDriver.nationality)
    : null;
  const championNationality = championDriver
    ? driverNationalityLabel(championDriver.nationality)
    : null;
  const championLogo = championTeam
    ? historicalTeamLogoUrl(championTeam.teamName)
    : null;

  return (
    <div>
      <div
        className="relative overflow-hidden border-b border-borderSubtle px-5 pb-5 pt-5"
        style={{
          background: `radial-gradient(90% 130% at 92% -20%, ${focus.color}99 0%, transparent 62%), linear-gradient(160deg, ${focus.color}33 0%, #141821 74%)`,
        }}
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-8 right-2 select-none font-mono text-[112px] font-black leading-none tracking-tighter"
          style={{ color: focus.color, opacity: 0.24 }}
        >
          {focusYear}
        </span>

        <div className="relative z-[1] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex min-h-touch items-center gap-1 rounded-full border border-white/15 bg-black/35 px-3 font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-textMain backdrop-blur transition hover:bg-black/60 hover:text-white"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Retour
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche saison"
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/15 bg-black/40 text-textMuted backdrop-blur transition hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative z-[1] mt-4">
          <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-textMuted">
            Fiche saison
          </p>
          <h2
            id="season-sheet-title"
            ref={headingRef}
            tabIndex={-1}
            className="mt-1 text-3xl font-black leading-none tracking-tight text-white focus:outline-none"
          >
            Saison {focusYear}
          </h2>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 font-mono text-[8.5px] font-extrabold uppercase tracking-[0.1em] ${
                inProgress
                  ? "border-teal-300/40 bg-teal-300/10 text-teal-200"
                  : "border-white/15 bg-black/35 text-textMuted"
              }`}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full"
                style={{
                  backgroundColor: inProgress ? "#5EEAD4" : focus.color,
                }}
              />
              {inProgress ? "Saison en cours" : "Saison terminée"}
            </span>
            {round !== null && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/35 px-2 py-1 font-mono text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-textMuted">
                <CalendarDays className="h-2.5 w-2.5" aria-hidden="true" />
                {round} manche{round === 1 ? "" : "s"}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4">
        {loading && !summary && <SeasonDetailSkeleton />}

        {error && !summary && (
          <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[10px] text-amber-200">
            {error}
          </p>
        )}

        {summary && (
          <>
            <div className="grid gap-2 sm:grid-cols-2">
              <article className="rounded-2xl border border-borderSubtle bg-bgMain p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-amber-300">
                    {inProgress ? "Leader pilotes" : "Champion pilote"}
                  </span>
                  <Crown
                    className="h-3.5 w-3.5 text-amber-300"
                    aria-hidden="true"
                  />
                </div>
                {championDriver ? (
                  <>
                    <div className="mt-2 flex items-center gap-2.5">
                      <DriverAvatar
                        code={championDriver.code}
                        headshotUrl={championDriver.headshotUrl}
                        teamColorHex={championDriver.teamColorHex}
                        size={40}
                        className="shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-extrabold leading-tight text-textMain">
                          {championDriver.fullName}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 text-[10px] text-textMuted">
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor:
                                championDriver.teamColorHex,
                            }}
                          />
                          <span className="truncate">
                            {championDriver.teamName}
                          </span>
                          {championNationality && (
                            <>
                              <span aria-hidden="true">·</span>
                              <CountryFlag
                                iso={championIso}
                                label={championNationality}
                                size={12}
                              />
                            </>
                          )}
                        </span>
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/5 pt-2 text-[10px] text-textMuted">
                      <span>
                        <strong className="font-mono text-xs font-extrabold text-textMain">
                          {formatPoints(championDriver.points)}
                        </strong>{" "}
                        pts
                      </span>
                      <span>
                        <strong className="font-mono text-xs font-extrabold text-textMain">
                          {championDriver.wins}
                        </strong>{" "}
                        victoire{championDriver.wins === 1 ? "" : "s"}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-[11px] text-textMuted">
                    Donnée indisponible.
                  </p>
                )}
              </article>

              <article className="rounded-2xl border border-borderSubtle bg-bgMain p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-amber-300">
                    {inProgress
                      ? "Leader constructeurs"
                      : "Champion constructeur"}
                  </span>
                  <Trophy
                    className="h-3.5 w-3.5 text-amber-300"
                    aria-hidden="true"
                  />
                </div>
                {championTeam ? (
                  <>
                    <div className="mt-2 flex items-center gap-2.5">
                      <TeamLogo
                        teamName={championTeam.teamName}
                        seasonYear={activeSeasonYear}
                        teamColorHex={championTeam.teamColorHex}
                        size={34}
                        src={championLogo ?? undefined}
                        light={Boolean(championLogo)}
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-extrabold leading-tight text-textMain">
                          {championTeam.teamName}
                        </span>
                        <span className="mt-0.5 block text-[10px] text-textMuted">
                          P1 · {formatPoints(championTeam.points)} pts
                        </span>
                      </span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-white/5 pt-2 text-[10px] text-textMuted">
                      <span>
                        <strong className="font-mono text-xs font-extrabold text-textMain">
                          {formatPoints(championTeam.points)}
                        </strong>{" "}
                        points
                      </span>
                      <span>
                        <strong className="font-mono text-xs font-extrabold text-textMain">
                          {championTeam.wins}
                        </strong>{" "}
                        victoire{championTeam.wins === 1 ? "" : "s"}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-[11px] text-textMuted">
                    Donnée indisponible.
                  </p>
                )}
              </article>
            </div>

            <section
              className="rounded-2xl border bg-white/[0.02] px-3 py-2.5"
              style={{ borderColor: `${focus.color}55` }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[8.5px] font-extrabold uppercase tracking-[0.1em] text-textMuted">
                  {focus.kind === "driver"
                    ? `Ce pilote en ${focusYear}`
                    : `Cette écurie en ${focusYear}`}
                </span>
                {focus.position === 1 && (
                  <span className="inline-flex items-center gap-1 font-mono text-[8px] font-extrabold uppercase tracking-[0.08em] text-amber-300">
                    <Trophy className="h-2.5 w-2.5" aria-hidden="true" />
                    Champion
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-sm font-extrabold text-textMain">
                  {focus.name}
                  {focus.teamName && (
                    <span className="ml-1.5 font-normal text-[10px] text-textMuted">
                      · {focus.teamName}
                    </span>
                  )}
                </span>
                <span className="font-mono text-[11px] font-bold text-textMuted">
                  P{focus.position} ·{" "}
                  <span className="text-telemetry">
                    {formatPoints(focus.points)} pts
                  </span>{" "}
                  · {focus.wins} victoire
                  {focus.wins === 1 ? "" : "s"}
                </span>
              </div>
            </section>

            <SeasonTopList
              title="Top 3 pilotes"
              variant="driver"
              seasonYear={activeSeasonYear}
              highlightKey={highlightKey}
              rows={summary.drivers.slice(0, 3).map((driver) => ({
                key: driver.driverExternalId,
                position: driver.position,
                primary: driver.fullName,
                secondary: driver.teamName,
                color: driver.teamColorHex,
                points: driver.points,
                wins: driver.wins,
                code: driver.code,
                headshotUrl: driver.headshotUrl,
              }))}
            />

            <SeasonTopList
              title="Top 3 constructeurs"
              variant="constructor"
              seasonYear={activeSeasonYear}
              highlightKey={focus.kind === "constructor" ? focus.name : undefined}
              rows={summary.constructors.slice(0, 3).map((entry) => {
                const logo = historicalTeamLogoUrl(entry.teamName);
                return {
                  key: entry.teamName,
                  position: entry.position,
                  primary: entry.teamName,
                  color: entry.teamColorHex,
                  points: entry.points,
                  wins: entry.wins,
                  logoSrc: logo ?? undefined,
                  logoLight: Boolean(logo),
                };
              })}
            />

            <p className="flex items-center justify-center gap-1.5 text-center text-[10px] text-textMuted">
              <Trophy className="h-3 w-3 text-amber-300" aria-hidden="true" />
              {inProgress
                ? `Classement après la manche ${round ?? "—"}`
                : "Classement final officiel"}{" "}
              · Jolpica
            </p>
            <p className="text-center text-[8px] leading-relaxed text-textMuted/70">
              Photos : F1 media / Wikimedia Commons · Logos historiques :
              Wikimedia Commons
            </p>
          </>
        )}
      </div>
    </div>
  );
}

function SeasonTopList({
  title,
  variant,
  seasonYear,
  rows,
  highlightKey,
}: {
  title: string;
  variant: "driver" | "constructor";
  seasonYear: number;
  rows: Array<{
    key: string;
    position: number;
    primary: string;
    secondary?: string;
    color: string;
    points: string;
    wins: number;
    code?: string;
    headshotUrl?: string | null;
    logoSrc?: string | null;
    logoLight?: boolean;
  }>;
  highlightKey?: string;
}) {
  if (rows.length === 0) return null;
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-1.5 px-0.5 text-xs font-extrabold text-textMain">
        <BarChart3 className="h-3.5 w-3.5 text-telemetry" aria-hidden="true" />
        {title}
      </h3>
      <ul className="overflow-hidden rounded-2xl border border-borderSubtle bg-bgMain">
        {rows.map((row) => {
          const highlighted = highlightKey === row.key;
          return (
            <li
              key={row.key}
              className={`grid grid-cols-[34px_1fr_64px] items-center gap-2 border-t border-white/5 px-2.5 py-2 text-[10.5px] first:border-t-0 ${
                highlighted
                  ? "bg-telemetry/10 shadow-[inset_3px_0_0_#00D2BE]"
                  : ""
              }`}
            >
              <span
                className={`inline-flex w-fit items-center justify-center rounded-md border px-1.5 py-0.5 font-mono text-[9px] font-extrabold ${positionBadge(
                  row.position,
                )}`}
              >
                P{row.position}
              </span>
              <span className="flex min-w-0 items-center gap-2">
                {variant === "driver" ? (
                  <DriverAvatar
                    code={row.code ?? row.primary.slice(0, 3).toUpperCase()}
                    headshotUrl={row.headshotUrl ?? null}
                    teamColorHex={row.color}
                    size={22}
                    className="shrink-0"
                  />
                ) : (
                  <TeamLogo
                    teamName={row.primary}
                    seasonYear={seasonYear}
                    teamColorHex={row.color}
                    size={20}
                    src={row.logoSrc}
                    light={row.logoLight}
                  />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-extrabold text-textMain">
                    {row.primary}
                  </span>
                  {row.secondary && (
                    <span className="mt-0.5 block truncate text-[9.5px] text-textMuted">
                      {row.secondary}
                    </span>
                  )}
                </span>
              </span>
              <span className="text-right font-mono text-[10.5px] font-extrabold text-telemetry">
                {formatPoints(row.points)}
                <small className="mt-0.5 block font-mono text-[8px] font-semibold text-textMuted">
                  {row.wins} vic.
                </small>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function SeasonDetailSkeleton() {
  return (
    <div className="space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="h-28 animate-pulse rounded-2xl bg-surfaceAlt/70" />
        <div className="h-28 animate-pulse rounded-2xl bg-surfaceAlt/70" />
      </div>
      <div className="h-14 animate-pulse rounded-2xl bg-surfaceAlt/70" />
      <div className="h-32 animate-pulse rounded-2xl bg-surfaceAlt/70" />
    </div>
  );
}
