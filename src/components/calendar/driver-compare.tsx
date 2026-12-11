"use client";

import { useEffect, useRef } from "react";
import { Loader2, X } from "lucide-react";

import {
  driverNationalityIso,
  driverNationalityLabel,
} from "@/lib/driver-nationality";

import { CountryFlag } from "@/components/ui/country-flag";
import { DriverAvatar } from "@/components/ui/driver-avatar";

import type { CompareDriverStat } from "./driver-types";

function formatPoints(value: string): string {
  const points = Number.parseFloat(value);
  if (!Number.isFinite(points)) return value;
  return new Intl.NumberFormat("fr-FR", {
    maximumFractionDigits: 2,
  }).format(points);
}

function numericPoints(value: string): number {
  const points = Number.parseFloat(value);
  return Number.isFinite(points) ? points : 0;
}

function winner(
  a: number | null,
  b: number | null,
  lowerIsBetter = false,
): "a" | "b" | null {
  if (a === null || b === null || a === b) return null;
  if (lowerIsBetter) return a < b ? "a" : "b";
  return a > b ? "a" : "b";
}

function CompareHeader({
  stat,
  align,
}: {
  stat: CompareDriverStat;
  align: "left" | "right";
}) {
  const driver = stat.driver;
  const flag = driverNationalityIso(driver.nationality);
  const nationality = driverNationalityLabel(driver.nationality);
  const alignClass = align === "right" ? "text-right" : "text-left";
  const rowClass =
    align === "right" ? "flex-row-reverse text-right" : "flex-row text-left";

  return (
    <div className={`flex items-center gap-2.5 ${rowClass}`}>
      <DriverAvatar
        code={driver.code}
        headshotUrl={driver.headshotUrl}
        teamColorHex={driver.teamColorHex}
        size={52}
      />
      <div className={`min-w-0 ${alignClass}`}>
        <p className="truncate text-sm font-black leading-tight text-textMain">
          {driver.fullName}
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-[10px] text-textMuted">
          {align === "right" && flag && (
            <CountryFlag iso={flag} label={nationality} size={13} />
          )}
          <span className="truncate">{driver.teamName}</span>
          {align === "left" && flag && (
            <CountryFlag iso={flag} label={nationality} size={13} />
          )}
        </p>
      </div>
    </div>
  );
}

export function DriverCompare({
  left,
  right,
  seasonYear,
  onClose,
}: {
  left: CompareDriverStat;
  right: CompareDriverStat;
  seasonYear: number;
  onClose: () => void;
}) {
  const a = left.driver;
  const b = right.driver;
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      event.preventDefault();
      closeRef.current?.focus();
    };
    document.addEventListener("keydown", handleTab);
    return () => document.removeEventListener("keydown", handleTab);
  }, []);

  const career = (
    key: "seasons" | "wins" | "titles",
  ): [number | null, number | null] => [
    left.career ? left.career[key] : null,
    right.career ? right.career[key] : null,
  ];
  const seasons = career("seasons");
  const careerWins = career("wins");
  const titles = career("titles");

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="driver-compare-title"
        className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-borderSubtle bg-surface shadow-2xl md:max-h-[88dvh] md:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="relative border-b border-borderSubtle bg-surfaceAlt/60 px-4 py-4">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Fermer la comparaison"
            className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted transition hover:text-textMain"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>

          <h2
            id="driver-compare-title"
            className="mb-3 text-[10px] font-extrabold uppercase tracking-[0.14em] text-textMuted"
          >
            Face-à-face · Saison {seasonYear}
          </h2>

          <div className="grid grid-cols-[1fr_44px_1fr] items-center gap-2">
            <CompareHeader stat={left} align="left" />
            <span className="grid h-9 w-9 place-items-center rounded-full border border-racingRed/40 bg-racingRed/15 font-mono text-[10px] font-black text-racingRedLight">
              VS
            </span>
            <CompareHeader stat={right} align="right" />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-3">
          <div className="overflow-hidden rounded-2xl border border-borderSubtle bg-bgMain">
            <CompareRow
              label="Championnat"
              a={`P${a.position}`}
              b={`P${b.position}`}
              winner={winner(a.position, b.position, true)}
            />
            <CompareRow
              label="Points"
              a={formatPoints(a.points)}
              b={formatPoints(b.points)}
              winner={winner(numericPoints(a.points), numericPoints(b.points))}
            />
            <CompareRow
              label="Victoires"
              a={String(a.wins)}
              b={String(b.wins)}
              winner={winner(a.wins, b.wins)}
            />
            <CompareRow
              label="Podiums"
              a={String(a.podiums)}
              b={String(b.podiums)}
              winner={winner(a.podiums, b.podiums)}
            />
            <CompareRow
              label="Poles"
              a={String(a.poles)}
              b={String(b.poles)}
              winner={winner(a.poles, b.poles)}
            />
            <CompareRow
              label="Meilleurs tours"
              a={String(a.fastestLaps)}
              b={String(b.fastestLaps)}
              winner={winner(a.fastestLaps, b.fastestLaps)}
            />
            <CompareRow
              label="Départs"
              a={String(a.starts)}
              b={String(b.starts)}
              winner={winner(a.starts, b.starts)}
            />
            <CompareRow
              label="Saisons"
              a={seasons[0] === null ? "…" : String(seasons[0])}
              b={seasons[1] === null ? "…" : String(seasons[1])}
              winner={winner(seasons[0], seasons[1])}
            />
            <CompareRow
              label="Victoires carrière"
              a={careerWins[0] === null ? "…" : String(careerWins[0])}
              b={careerWins[1] === null ? "…" : String(careerWins[1])}
              winner={winner(careerWins[0], careerWins[1])}
            />
            <CompareRow
              label="Titres"
              a={titles[0] === null ? "…" : String(titles[0])}
              b={titles[1] === null ? "…" : String(titles[1])}
              winner={winner(titles[0], titles[1])}
              last
            />
          </div>

          {(left.loading || right.loading) && (
            <p className="mt-2 flex items-center justify-center gap-1.5 text-[10px] text-textMuted">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              Chargement de l’historique…
            </p>
          )}
          {(left.error || right.error) && (
            <p className="mt-2 text-center text-[10px] text-amber-200">
              Historique partiel : certaines lignes de carrière sont
              indisponibles.
            </p>
          )}

          <p className="mt-3 text-center text-[10px] text-textMuted">
            Saison en cours + historique officiel Jolpica.
          </p>
        </div>
      </div>
    </div>
  );
}

function CompareRow({
  label,
  a,
  b,
  winner,
  last = false,
}: {
  label: string;
  a: string;
  b: string;
  winner: "a" | "b" | null;
  last?: boolean;
}) {
  return (
    <div
      className={`grid grid-cols-[1fr_96px_1fr] items-center gap-2 px-3 py-2 ${
        last ? "" : "border-b border-white/5"
      }`}
    >
      <span
        className={`text-right font-mono text-[12px] font-extrabold ${
          winner === "a" ? "text-amber-300" : "text-textMain"
        }`}
      >
        {a}
      </span>
      <span className="text-center text-[9px] font-bold uppercase tracking-[0.08em] text-textMuted">
        {label}
      </span>
      <span
        className={`font-mono text-[12px] font-extrabold ${
          winner === "b" ? "text-amber-300" : "text-textMain"
        }`}
      >
        {b}
      </span>
    </div>
  );
}
