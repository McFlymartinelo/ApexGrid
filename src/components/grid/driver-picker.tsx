"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ListOrdered, Search, X } from "lucide-react";

import type { BetKey, SessionType } from "@/lib/domain";
import {
  findPositionSlot,
  isPositionSlot,
  type DraftPicks,
} from "@/lib/grid-picks";
import { parseOddToCents } from "@/lib/odds";
import type { WeekendDriver, WeekendOdds } from "@/lib/weekend-types";

import { DriverAvatar } from "@/components/ui/driver-avatar";

import { betMetaFor, oddForBet } from "./bet-meta";

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function DriverPicker({
  open,
  bet,
  sessionType,
  drivers,
  odds,
  picks,
  onSelect,
  onPrefill,
  prefilledSlots,
  onClose,
}: {
  open: boolean;
  bet: BetKey;
  sessionType: SessionType;
  drivers: WeekendDriver[];
  odds: WeekendOdds[];
  picks: DraftPicks;
  onSelect: (driverExternalId: string) => void;
  /** Fill the whole grid from the odds order (favourite first). */
  onPrefill: () => void;
  /** Number of ordered slots the prefill will fill (10 or 3). */
  prefilledSlots: number;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const oddsByDriver = useMemo(
    () => new Map(odds.map((entry) => [entry.driverExternalId, entry])),
    [odds],
  );
  const meta = betMetaFor(bet, sessionType);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const focus = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(focus);
  }, [open, bet]);

  useEffect(() => {
    if (!open) return;

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", handleKey);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  if (!open) return null;

  const needle = normalize(query);
  const filtered = drivers
    .filter((driver) => driver.isActive)
    .filter((driver) =>
      needle.length === 0
        ? true
        : normalize(
            `${driver.fullName} ${driver.code} ${driver.teamName}`,
          ).includes(needle),
    )
    .sort((a, b) => {
      const oddA = oddValue(a, bet, oddsByDriver);
      const oddB = oddValue(b, bet, oddsByDriver);
      if (oddA !== oddB) return oddA - oddB;
      return a.fullName.localeCompare(b.fullName, "fr");
    });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="driver-picker-title"
        className="flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-borderSubtle bg-surface shadow-2xl md:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-borderSubtle p-4">
          <div>
            <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-telemetry">
              Sélection pilote · {meta.short}
            </span>
            <h2
              id="driver-picker-title"
              className="mt-0.5 text-base font-extrabold text-textMain"
            >
              {meta.label}
            </h2>
            <p className="mt-0.5 text-[11px] text-textMuted">
              {meta.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la sélection de pilote"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted transition hover:text-textMain"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2 border-b border-borderSubtle bg-bgMain/80 p-3">
          <button
            type="button"
            onClick={onPrefill}
            className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl border border-telemetry/40 bg-telemetry/10 text-[11px] font-extrabold text-telemetry transition hover:bg-telemetry/15"
          >
            <ListOrdered className="h-4 w-4" aria-hidden="true" />
            Pré-remplir P1 → P{prefilledSlots} selon l&apos;ordre des cotes
          </button>
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-textMuted"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filtrer par pilote, code (VER) ou écurie…"
              aria-label="Rechercher un pilote"
              className="min-h-touch w-full rounded-xl border border-borderSubtle bg-surface pl-9 pr-3 text-xs text-textMain placeholder:text-textMuted focus:border-telemetry focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {filtered.length === 0 ? (
            <p className="px-3 py-8 text-center text-xs text-textMuted">
              Aucun pilote ne correspond à cette recherche.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {filtered.map((driver) => {
                const selected = picks[bet] === driver.externalId;
                const odd = oddForBet(
                  oddsByDriver.get(driver.externalId),
                  bet,
                );
                const otherSlot =
                  isPositionSlot(bet) && !selected
                    ? findPositionSlot(picks, driver.externalId)
                    : null;

                return (
                  <li key={driver.externalId}>
                    <button
                      type="button"
                      onClick={() => onSelect(driver.externalId)}
                      className={`flex min-h-touch w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                        selected
                          ? "border-racingRed bg-racingRed/15 text-white"
                          : "border-borderSubtle bg-bgMain text-textMain hover:bg-surfaceAlt"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <DriverAvatar
                          code={driver.code}
                          headshotUrl={driver.headshotUrl}
                          teamColorHex={driver.teamColorHex}
                          size={34}
                        />
                        <span className="min-w-0">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-extrabold">
                              {driver.fullName}
                            </span>
                            {driver.number !== null && (
                              <span className="font-mono text-[11px] text-textMuted">
                                #{driver.number}
                              </span>
                            )}
                            {otherSlot && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                                Déjà en {otherSlot.toUpperCase()} (échange)
                              </span>
                            )}
                          </span>
                          <span className="mt-0.5 block truncate text-[11px] text-textMuted">
                            {driver.teamName}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 rounded-lg border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-xs font-extrabold text-telemetry">
                        {odd ?? "—"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function oddValue(
  driver: WeekendDriver,
  bet: BetKey,
  oddsByDriver: Map<string, WeekendOdds>,
): number {
  const odd = oddForBet(oddsByDriver.get(driver.externalId), bet);
  if (!odd) return Number.MAX_SAFE_INTEGER;
  try {
    return parseOddToCents(odd);
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}
