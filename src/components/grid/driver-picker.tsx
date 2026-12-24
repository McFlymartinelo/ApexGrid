"use client";

import { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";

import { DriverAvatar } from "@/components/ui/driver-avatar";
import type { BetKey, SessionType } from "@/lib/domain";
import { driverLastName } from "@/lib/driver-name";
import {
  EMPTY_PICKS,
  findPositionSlot,
  isPositionSlot,
  type DraftPicks,
  type PositionSlot,
} from "@/lib/grid-picks";
import { parseOddToCents } from "@/lib/odds";
import { computePotentialScore } from "@/lib/scoring";
import type { WeekendDriver, WeekendOdds } from "@/lib/weekend-types";

import { oddForBet } from "./bet-meta";

const TITLE_ID = "driver-picker-title";

function questionFor(bet: BetKey): string {
  switch (bet) {
    case "pole":
      return "Qui prend la pole ?";
    case "fastest_lap":
      return "Qui signe le meilleur tour ?";
    case "dnf":
      return "Qui abandonne ?";
    default:
      return `Qui finit ${bet.toUpperCase()} ?`;
  }
}

function oddCents(odd: string | null): number {
  if (!odd) return Number.MAX_SAFE_INTEGER;
  try {
    return parseOddToCents(odd);
  } catch {
    return Number.MAX_SAFE_INTEGER;
  }
}

type PickerProps = {
  /** Null once every place is filled (desktop panel only). */
  bet: BetKey | null;
  sessionType: SessionType;
  slots: readonly PositionSlot[];
  drivers: WeekendDriver[];
  odds: WeekendOdds[];
  picks: DraftPicks;
  onSelect: (driverExternalId: string) => void;
  onChangeSlot: (slot: PositionSlot) => void;
};

/** Desktop: the list stays next to the grid. */
export function DriverPickerPanel(props: PickerProps) {
  return (
    <section
      aria-labelledby={TITLE_ID}
      className="sticky top-20 flex max-h-[calc(100dvh-13rem)] flex-col self-start overflow-hidden rounded-2xl border border-borderSubtle bg-surface"
    >
      <h2
        id={TITLE_ID}
        aria-live="polite"
        className="px-4 pt-4 text-xl font-black tracking-tight text-textMain"
      >
        {props.bet ? questionFor(props.bet) : "Ta grille est complète"}
      </h2>
      {props.bet ? (
        <DriverList {...props} bet={props.bet} />
      ) : (
        <p className="px-4 pb-4 pt-1 text-[13px] text-textMuted">
          Clique sur une place pour changer de pilote.
        </p>
      )}
    </section>
  );
}

/** Phone and tablet: bottom sheet that moves on to the next empty place. */
export function DriverPickerSheet({
  onClose,
  ...props
}: PickerProps & { bet: BetKey; onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const trigger = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const buttons = [...dialog.querySelectorAll<HTMLElement>("button")];
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      const current = document.activeElement;
      if (event.shiftKey && (current === first || current === dialog)) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", handleKey);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKey);
      document.body.style.overflow = previousOverflow;
      if (trigger instanceof HTMLElement) {
        trigger.focus({ preventScroll: true });
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 backdrop-blur-sm md:items-center md:p-6"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        className="flex h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-borderSubtle bg-surface shadow-2xl focus:outline-none md:rounded-3xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-3.5">
          <h2
            id={TITLE_ID}
            aria-live="polite"
            className="text-xl font-black tracking-tight text-textMain"
          >
            {questionFor(props.bet)}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la sélection de pilote"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted transition hover:text-textMain"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <DriverList {...props} bet={props.bet} />
      </div>
    </div>
  );
}

function DriverList({
  bet,
  sessionType,
  slots,
  drivers,
  odds,
  picks,
  onSelect,
  onChangeSlot,
}: PickerProps & { bet: BetKey }) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [bet]);

  const rows = useMemo(() => {
    const oddsByDriver = new Map(
      odds.map((entry) => [entry.driverExternalId, entry]),
    );
    return drivers
      .filter((driver) => driver.isActive)
      .map((driver) => {
        const id = driver.externalId;
        const odd = oddForBet(oddsByDriver.get(id), bet);
        const selected = picks[bet] === id;
        return {
          driver,
          odd,
          selected,
          points:
            computePotentialScore({
              sessionType,
              picks: { ...EMPTY_PICKS, [bet]: id },
              odds,
            }).lines.find((line) => line.bet === bet)?.points ?? 0,
          otherSlot:
            isPositionSlot(bet) && !selected
              ? findPositionSlot(picks, id)
              : null,
        };
      })
      .sort(
        (a, b) =>
          // Drivers still free come first, favourites on top.
          Number(a.otherSlot !== null) - Number(b.otherSlot !== null) ||
          oddCents(a.odd) - oddCents(b.odd) ||
          a.driver.fullName.localeCompare(b.driver.fullName, "fr"),
      );
  }, [bet, drivers, odds, picks, sessionType]);

  return (
    <>
      {isPositionSlot(bet) && (
        <div
          role="group"
          aria-label="Place à remplir"
          className="grid gap-1 px-4 pt-3"
          style={{
            gridTemplateColumns: `repeat(${slots.length}, minmax(0, 1fr))`,
          }}
        >
          {slots.map((slot, index) => (
            <button
              key={slot}
              type="button"
              onClick={() => onChangeSlot(slot)}
              aria-pressed={slot === bet}
              aria-label={`Place ${index + 1}, ${picks[slot] ? "remplie" : "vide"}`}
              className={`min-h-touch rounded-[10px] border font-mono text-[13px] font-extrabold transition ${
                slot === bet
                  ? "border-racingRed bg-racingRed text-white"
                  : picks[slot]
                    ? "border-telemetry/35 bg-telemetry/10 text-telemetry"
                    : "border-slate-500 text-textMain hover:bg-surfaceAlt"
              }`}
            >
              {index + 1}
            </button>
          ))}
        </div>
      )}

      <ul
        ref={listRef}
        className="mt-3 min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain border-t border-borderSubtle p-3"
      >
        {rows.map(({ driver, odd, selected, points, otherSlot }) => (
          <li key={driver.externalId}>
            <button
              type="button"
              onClick={() => onSelect(driver.externalId)}
              aria-pressed={selected}
              className={`flex min-h-[54px] w-full items-center gap-3 rounded-xl border px-3 text-left transition ${
                selected
                  ? "border-racingRed bg-racingRed/15"
                  : "border-borderSubtle bg-bgMain hover:bg-surfaceAlt"
              }`}
            >
              <DriverAvatar
                code={driver.code}
                headshotUrl={driver.headshotUrl}
                teamColorHex={driver.teamColorHex}
                size={36}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-bold leading-tight text-textMain">
                  {driverLastName(driver.fullName)}
                </span>
                <span
                  className={`block truncate text-xs ${
                    otherSlot ? "text-amber-300" : "text-textMuted"
                  }`}
                >
                  {selected
                    ? "Choisi ici"
                    : otherSlot
                      ? `Déjà en ${otherSlot.toUpperCase()}, ${
                          picks[bet] === null ? "déplacer" : "échanger"
                        }`
                      : driver.teamName}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-sm font-extrabold text-telemetry">
                  {odd ? `+${points}` : "—"}
                </span>
                <span className="block text-xs text-textMuted">
                  {odd ? `cote ${odd}` : "sans cote"}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
