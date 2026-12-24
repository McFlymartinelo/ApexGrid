"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, KeyRound, Loader2, Plus, Users, X } from "lucide-react";

import { createLeague, joinLeague } from "@/app/(app)/leagues/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import type { LeagueActionError } from "@/lib/league-types";

const ERROR_MESSAGES: Record<LeagueActionError, string> = {
  UNAUTHENTICATED: "Ta session a expiré. Reconnecte-toi.",
  INVALID_INPUT: "Le nom de la ligue doit contenir entre 2 et 48 caractères.",
  NO_ACTIVE_SEASON: "Aucune saison active : impossible de créer une ligue.",
  RATE_LIMITED: "Trop de tentatives. Patiente avant de réessayer.",
  INVALID_CODE: "Code invalide. Vérifie les 8 caractères et la saison en cours.",
  INTERNAL: "Un problème est survenu. Réessaie dans un instant.",
};

function normalizeCode(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8);
}

function errorMessage(error: LeagueActionError, retryAfter?: number): string {
  if (error === "RATE_LIMITED" && typeof retryAfter === "number") {
    const wait = retryAfter >= 60 ? `${Math.ceil(retryAfter / 60)} min` : `${retryAfter} s`;
    return `Trop de tentatives. Réessaie dans ${wait}.`;
  }
  return ERROR_MESSAGES[error];
}

export function LeagueActions() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const closeRef = useRef<() => void>(() => {});

  useEffect(() => {
    closeRef.current = () => {
      if (busy) return;
      setOpen(false);
      setError(null);
      setName("");
      setCode("");
      setShowCreateForm(false);
    };
  }, [busy]);

  useEffect(() => {
    if (!open) return;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    document.addEventListener("keydown", onKey);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy("create");

    const result = await createLeague({ name });
    setBusy(null);

    if (!result.ok) {
      setError(errorMessage(result.error, result.retryAfterSeconds));
      return;
    }

    setOpen(false);
    setName("");
    setToast({
      id: Date.now(),
      tone: "success",
      text: `Ligue créée. Code d'invitation : ${result.inviteCode ?? "—"}.`,
    });
    router.push(`/leagues?league=${result.leagueId}`);
    router.refresh();
  }

  async function handleJoin(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy("join");

    const result = await joinLeague({ code });
    setBusy(null);

    if (!result.ok) {
      setError(errorMessage(result.error, result.retryAfterSeconds));
      return;
    }

    setOpen(false);
    setCode("");
    setToast({
      id: Date.now(),
      tone: "success",
      text: "Ligue rejointe. Bienvenue !",
    });
    router.push(`/leagues?league=${result.leagueId}`);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setError(null);
          setName("");
          setCode("");
          setShowCreateForm(false);
        }}
        className="flex min-h-touch shrink-0 items-center gap-1.5 rounded-xl bg-racingRed px-3.5 text-xs font-extrabold text-white shadow-lg shadow-racingRed/20 transition hover:bg-[#c00500]"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Créer / Rejoindre
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => closeRef.current()}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="league-modal-title"
            className="max-h-[90dvh] w-full max-w-[380px] overflow-y-auto rounded-3xl border border-borderSubtle bg-surface p-5 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2
                id="league-modal-title"
                className="text-base font-extrabold text-textMain"
              >
                Ligues privées
              </h2>
              <button
                type="button"
                onClick={() => closeRef.current()}
                aria-label="Fermer la fenêtre des ligues"
                className="grid h-11 w-11 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted transition hover:text-textMain"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <form
              onSubmit={handleJoin}
              className="mt-4 space-y-2.5 rounded-2xl border border-borderSubtle bg-bgMain p-3.5"
            >
              <label
                htmlFor="league-code"
                className="flex items-center gap-2 text-xs font-bold text-textMain"
              >
                <KeyRound className="h-4 w-4 text-telemetry" aria-hidden="true" />
                Rejoindre avec un code (8 caractères)
              </label>
              <input
                id="league-code"
                type="text"
                maxLength={8}
                autoComplete="off"
                autoFocus
                value={code}
                onChange={(event) => setCode(normalizeCode(event.target.value))}
                placeholder="Ex : TRP26F1A"
                className="min-h-touch w-full rounded-xl border border-borderSubtle bg-surface px-3 font-mono text-sm uppercase tracking-wider text-textMain placeholder:font-sans placeholder:tracking-normal placeholder:text-textMuted focus:border-telemetry focus:outline-none"
              />
              <button
                type="submit"
                disabled={busy !== null || code.length !== 8}
                className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-surfaceAlt text-xs font-extrabold text-telemetry transition hover:bg-borderSubtle disabled:opacity-50"
              >
                {busy === "join" && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                Rejoindre la ligue
              </button>
            </form>

            <div className="mt-3 space-y-2.5 rounded-2xl border border-borderSubtle bg-bgMain p-3.5">
              {showCreateForm ? (
                <form onSubmit={handleCreate} className="space-y-2.5">
                  <label
                    htmlFor="league-name"
                    className="flex items-center gap-2 text-xs font-bold text-textMain"
                  >
                    <Users className="h-4 w-4 text-telemetry" aria-hidden="true" />
                    Nom de la nouvelle ligue
                  </label>
                  <input
                    id="league-name"
                    type="text"
                    autoFocus
                    required
                    minLength={2}
                    maxLength={48}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Ex : Paddock Yvelines"
                    className="min-h-touch w-full rounded-xl border border-borderSubtle bg-surface px-3 text-xs text-textMain placeholder:text-textMuted focus:border-racingRed focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busy !== null || name.trim().length < 2}
                      className="flex min-h-touch flex-1 items-center justify-center gap-2 rounded-xl bg-racingRed text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
                    >
                      {busy === "create" && (
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      )}
                      Créer la ligue
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCreateForm(false);
                        setName("");
                        setError(null);
                      }}
                      disabled={busy !== null}
                      className="min-h-touch rounded-xl border border-borderSubtle bg-surface px-3 text-xs font-bold text-textMuted transition hover:text-textMain disabled:opacity-50"
                    >
                      Annuler
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowCreateForm(true);
                  }}
                  disabled={busy !== null}
                  className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-racingRed text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Créer une ligue
                </button>
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-rose-200"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            )}
          </div>
        </div>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </>
  );
}
