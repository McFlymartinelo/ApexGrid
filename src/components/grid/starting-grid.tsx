"use client";

import type { CarKey } from "@/lib/car-3d/specs";
import type { PositionSlot } from "@/lib/grid-picks";

import { GridCar } from "./grid-car";

export type GridSlotTone = "gain" | "exact" | "neutral" | "pending" | "lost";

export type GridSlotView = {
  slot: PositionSlot;
  position: number;
  driver: {
    name: string;
    number: number | null;
    color: string;
    car: CarKey | null;
    /** 0 or 1 within the team. */
    teammate: number;
  } | null;
  /** Points, e.g. "+59". */
  value: string;
  tone: GridSlotTone;
  /** Odd before the race, finishing place after it. */
  detail: string;
};

const TONES: Record<GridSlotTone, string> = {
  gain: "text-telemetry",
  exact: "text-emerald-400",
  neutral: "text-textMain",
  pending: "text-amber-300",
  lost: "text-textMuted",
};

/** Staggered starting grid: odd places on the left, even ones lower right. */
export function StartingGrid({
  slots,
  activeSlot,
  editable,
  onPick,
}: {
  slots: readonly GridSlotView[];
  activeSlot: PositionSlot | null;
  editable: boolean;
  onPick: (slot: PositionSlot) => void;
}) {
  return (
    <section
      aria-label="Grille de départ"
      className="rounded-2xl border border-borderSubtle bg-surface px-2.5 pb-3.5 pt-3"
    >
      <ol className="grid grid-cols-2 gap-x-2 pb-[56px]">
        {slots.map((entry) => {
          const active = editable && entry.slot === activeSlot;
          const exact = entry.tone === "exact";
          const { driver } = entry;
          const label = driver
            ? [
                `Place ${entry.position}`,
                driver.name,
                entry.detail,
                entry.value && `${entry.value} points`,
              ]
                .filter(Boolean)
                .join(", ")
            : `Place ${entry.position}, ${editable ? "à choisir" : "vide"}`;

          return (
            <li
              key={entry.slot}
              className={`-mb-[56px] ${entry.position % 2 === 0 ? "mt-[56px]" : ""}`}
            >
              <button
                type="button"
                onClick={() => onPick(entry.slot)}
                disabled={!editable}
                aria-label={label}
                aria-current={active ? "true" : undefined}
                className={`flex h-[120px] w-full items-center gap-2 rounded border-t-2 px-1 text-left transition ${
                  active
                    ? "border-racingRed bg-racingRed/15"
                    : exact
                      ? "border-emerald-400 bg-emerald-500/10"
                      : `border-slate-600 ${editable ? "hover:bg-surfaceAlt" : ""}`
                }`}
              >
                <span
                  className={active ? "text-racingRedLight" : "text-slate-500"}
                >
                  <GridCar
                    car={driver?.car ?? null}
                    accent={driver?.teammate}
                    color={driver?.color}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={`block font-mono text-[13px] font-extrabold ${
                      active
                        ? "text-racingRedLight"
                        : entry.position === 1
                          ? "text-amber-400"
                          : "text-textMuted"
                    }`}
                  >
                    P{entry.position}
                    {driver && driver.number !== null && (
                      <span className="font-normal text-textMuted">
                        {" "}
                        n°{driver.number}
                      </span>
                    )}
                  </span>
                  {driver ? (
                    <>
                      <span className="mt-0.5 block break-words text-[15px] font-extrabold leading-tight text-textMain">
                        {driver.name}
                      </span>
                      <span
                        className={`mt-0.5 block font-mono text-sm font-bold ${TONES[entry.tone]}`}
                      >
                        {entry.value}
                      </span>
                      <span className="block text-xs text-textMuted">
                        {entry.detail}
                      </span>
                    </>
                  ) : (
                    <span
                      className={`mt-0.5 block text-[15px] font-bold ${
                        active
                          ? "text-racingRedLight"
                          : editable
                            ? "text-textMain"
                            : "text-textMuted"
                      }`}
                    >
                      {editable ? "Choisir" : "Vide"}
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
