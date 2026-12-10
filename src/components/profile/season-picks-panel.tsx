"use client";

import { Lock, Trophy } from "lucide-react";
import { useState, useTransition } from "react";

import { saveSeasonPickAction } from "@/app/(app)/profile/actions";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { TeamLogo } from "@/components/ui/team-logo";
import type { SeasonPickKind, SeasonPickState } from "@/lib/season-picks";
import type { SeasonPicksView } from "@/lib/season-picks-service";

const ERRORS: Record<string, string> = {
  SEASON_PICKS_CLOSED: "Les pronostics de saison sont fermés.",
  INVALID_CHOICE: "Ce choix n'est pas disponible.",
  UNAUTHENTICATED: "Reconnecte-toi pour pronostiquer.",
};

const STATE_BADGE: Record<SeasonPickState, { text: string; className: string }> = {
  OPEN: { text: "Ouvert", className: "border-telemetry/30 bg-telemetry/15 text-telemetry" },
  LOCKED: { text: "Verrouillé", className: "border-amber-500/30 bg-amber-500/15 text-amber-300" },
  WON: { text: "Gagné", className: "border-emerald-500/30 bg-emerald-500/15 text-emerald-400" },
  LOST: { text: "Perdu", className: "border-rose-500/30 bg-rose-500/15 text-rose-200" },
};

function formatLock(iso: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function SeasonPicksPanel({ view }: { view: SeasonPicksView }) {
  const [picks, setPicks] = useState(view.picks);
  const [openKind, setOpenKind] = useState<SeasonPickKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const driversByExternal = new Map(view.drivers.map((d) => [d.externalId, d]));
  const constructorsByName = new Map(view.constructors.map((c) => [c.teamName, c]));

  function choose(kind: SeasonPickKind, choice: string) {
    setError(null);
    startTransition(async () => {
      const result = await saveSeasonPickAction({ kind, choice });
      if (!result.ok) {
        setError(ERRORS[result.error] ?? "Enregistrement impossible, réessaie.");
        return;
      }
      setPicks((current) =>
        current.map((pick) =>
          pick.kind === kind ? { ...pick, choice, state: "OPEN" } : pick,
        ),
      );
      setOpenKind(null);
    });
  }

  return (
    <section
      aria-labelledby="season-picks-title"
      className="rounded-2xl border border-borderSubtle bg-surface p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2
            id="season-picks-title"
            className="flex items-center gap-2 text-sm font-extrabold text-textMain"
          >
            <Trophy className="h-4 w-4 text-telemetry" aria-hidden="true" />
            Pronostics de saison {view.seasonYear}
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            {view.open
              ? view.lockAtUtc
                ? `Modifiables jusqu'au ${formatLock(view.lockAtUtc)}.`
                : "Modifiables avant le premier Grand Prix."
              : "Fermés depuis le départ du premier Grand Prix."}{" "}
            Points bonus ajoutés à ton total de ligue en fin de saison.
          </p>
        </div>
        {!view.open ? (
          <Lock className="h-4 w-4 shrink-0 text-amber-300" aria-label="Verrouillé" />
        ) : null}
      </div>

      <ul className="mt-3 space-y-3">
        {picks.map((pick) => {
          const driver =
            pick.kind === "DRIVER_CHAMPION" && pick.choice
              ? driversByExternal.get(pick.choice)
              : undefined;
          const team =
            pick.kind === "CONSTRUCTOR_CHAMPION" && pick.choice
              ? constructorsByName.get(pick.choice)
              : undefined;
          const badge = STATE_BADGE[pick.state];
          const expanded = openKind === pick.kind;

          return (
            <li key={pick.kind} className="rounded-xl border border-borderSubtle bg-bgMain p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-textMuted">
                  {pick.label}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold ${badge.className}`}
                >
                  {badge.text} · {pick.state === "WON" ? `+${pick.points}` : `${pick.potentialPoints} pts`}
                </span>
              </div>

              <div className="mt-2 flex items-center gap-3">
                {driver ? (
                  <DriverAvatar
                    code={driver.code}
                    headshotUrl={driver.headshotUrl}
                    teamColorHex={driver.teamColorHex}
                    size={40}
                  />
                ) : team ? (
                  <TeamLogo
                    teamName={team.teamName}
                    seasonYear={view.seasonYear}
                    teamColorHex={team.teamColorHex}
                    size={40}
                  />
                ) : null}
                <span className="min-w-0 flex-1 truncate text-sm font-extrabold text-textMain">
                  {driver?.fullName ?? team?.teamName ?? "Pas encore de choix"}
                </span>
                {view.open ? (
                  <button
                    type="button"
                    onClick={() => setOpenKind(expanded ? null : pick.kind)}
                    aria-expanded={expanded}
                    className="min-h-touch shrink-0 rounded-xl border border-borderSubtle bg-surface px-3 text-[11px] font-extrabold text-textMain transition hover:bg-surfaceAlt"
                  >
                    {pick.choice ? "Changer" : "Choisir"}
                  </button>
                ) : null}
              </div>

              {expanded ? (
                <ul
                  className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2"
                  aria-label={pick.label}
                >
                  {pick.kind === "DRIVER_CHAMPION"
                    ? view.drivers.map((option) => (
                        <li key={option.externalId}>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => choose(pick.kind, option.externalId)}
                            aria-pressed={pick.choice === option.externalId}
                            className={`flex min-h-touch w-full items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition ${
                              pick.choice === option.externalId
                                ? "border-racingRed bg-racingRed/10"
                                : "border-borderSubtle bg-surface hover:bg-surfaceAlt"
                            }`}
                          >
                            <DriverAvatar
                              code={option.code}
                              headshotUrl={option.headshotUrl}
                              teamColorHex={option.teamColorHex}
                              size={32}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-extrabold text-textMain">
                                {option.fullName}
                              </span>
                              <span className="block truncate text-[11px] text-textMuted">
                                {option.teamName}
                              </span>
                            </span>
                            {option.standingPosition ? (
                              <span className="font-mono text-[11px] font-bold text-textMuted">
                                P{option.standingPosition}
                              </span>
                            ) : null}
                          </button>
                        </li>
                      ))
                    : view.constructors.map((option) => (
                        <li key={option.teamName}>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => choose(pick.kind, option.teamName)}
                            aria-pressed={pick.choice === option.teamName}
                            className={`flex min-h-touch w-full items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition ${
                              pick.choice === option.teamName
                                ? "border-racingRed bg-racingRed/10"
                                : "border-borderSubtle bg-surface hover:bg-surfaceAlt"
                            }`}
                          >
                            <TeamLogo
                              teamName={option.teamName}
                              seasonYear={view.seasonYear}
                              teamColorHex={option.teamColorHex}
                              size={32}
                            />
                            <span className="min-w-0 flex-1 truncate text-xs font-extrabold text-textMain">
                              {option.teamName}
                            </span>
                            {option.standingPosition ? (
                              <span className="font-mono text-[11px] font-bold text-textMuted">
                                P{option.standingPosition}
                              </span>
                            ) : null}
                          </button>
                        </li>
                      ))}
                </ul>
              ) : null}
            </li>
          );
        })}
      </ul>

      {error ? (
        <p role="alert" className="mt-3 text-[11px] font-bold text-rose-300">
          {error}
        </p>
      ) : null}
    </section>
  );
}
