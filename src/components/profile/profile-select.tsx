"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export type ProfileSelectOption = {
  value: string;
  label: string;
  hint?: string;
  position?: number | null;
  leading?: ReactNode;
};

/**
 * Dark, accessible dropdown used by the profile form. Native <select> popups
 * are OS-rendered (white on many browsers), so the profile uses this instead.
 */
export function ProfileSelect({
  label,
  value,
  onChange,
  options,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: ProfileSelectOption[];
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected =
    options.find((option) => option.value === value) ??
    options.find((option) => option.value === "");

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <span className="font-mono text-[11px] uppercase tracking-wider text-textMuted">
        {label}
      </span>

      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className="mt-1 flex min-h-touch w-full items-center gap-2.5 rounded-xl border border-borderSubtle bg-bgMain px-3 text-left outline-none transition focus:border-racingRed"
      >
        {selected?.leading ?? (
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-dashed border-borderSubtle text-[11px] text-textMuted">
            —
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-extrabold text-textMain">
            {selected?.label ?? "Aucun"}
          </span>
          {selected?.hint ? (
            <span className="block truncate text-[10px] text-textMuted">
              {selected.hint}
            </span>
          ) : null}
        </span>
        <ChevronDown
          className={`h-4 w-4 shrink-0 text-textMuted transition ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-borderSubtle bg-surface p-1 shadow-2xl shadow-black/40"
        >
          {options.map((option) => {
            const active = option.value === value;
            return (
              <li key={option.value || "none"}>
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`flex min-h-touch w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition ${
                    active
                      ? "bg-racingRed/10 text-textMain"
                      : "text-textMuted hover:bg-surfaceAlt hover:text-textMain"
                  }`}
                >
                  {option.leading ?? (
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-dashed border-borderSubtle text-[11px]">
                      —
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-extrabold text-textMain">
                      {option.label}
                    </span>
                    {option.hint ? (
                      <span className="block truncate text-[10px] text-textMuted">
                        {option.hint}
                      </span>
                    ) : null}
                  </span>
                  {option.position ? (
                    <span className="shrink-0 font-mono text-[10px] font-bold text-textMuted">
                      P{option.position}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
