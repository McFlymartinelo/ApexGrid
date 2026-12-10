"use client";

import { Check, Pencil, X } from "lucide-react";
import { useState, useTransition } from "react";

import { updateDisplayNameAction } from "@/app/(app)/profile/actions";
import {
  DISPLAY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MIN_LENGTH,
} from "@/lib/auth/constants";

export function DisplayNameForm({ initialName }: { initialName: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(initialName);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit() {
    setError(null);
    startTransition(async () => {
      const result = await updateDisplayNameAction({ displayName: value });
      if (!result.ok) {
        setError(
          result.error === "INVALID_DISPLAY_NAME"
            ? `Le pseudo doit faire ${DISPLAY_NAME_MIN_LENGTH} à ${DISPLAY_NAME_MAX_LENGTH} caractères.`
            : "Modification impossible, réessaie.",
        );
        return;
      }
      setEditing(false);
    });
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <h2 className="truncate text-lg font-black text-textMain">
          {initialName}
        </h2>
        <button
          type="button"
          onClick={() => {
            setValue(initialName);
            setEditing(true);
          }}
          aria-label="Modifier le pseudo"
          className="grid h-8 w-8 place-items-center rounded-lg border border-borderSubtle bg-surface text-textMuted transition hover:text-textMain"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div>
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          maxLength={DISPLAY_NAME_MAX_LENGTH}
          aria-label="Pseudo"
          autoFocus
          className="min-h-touch w-full min-w-0 rounded-xl border border-borderSubtle bg-bgMain px-3 text-sm font-bold text-textMain outline-none focus:border-racingRed"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label="Enregistrer"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-racingRed text-white disabled:opacity-60"
        >
          <Check className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setEditing(false)}
          aria-label="Annuler"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-borderSubtle bg-surface text-textMuted"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
      {error ? (
        <p role="alert" className="mt-1.5 text-[11px] font-bold text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}
