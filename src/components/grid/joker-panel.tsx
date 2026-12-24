"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  Loader2,
  Shield,
  Zap,
  type LucideIcon,
} from "lucide-react";

import {
  activateJokerAction,
  deactivateJokerAction,
} from "@/app/(app)/grid/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import {
  JOKER_ERROR_MESSAGES,
  JOKER_LABELS,
  type JokerActionResult,
  type JokerType,
} from "@/lib/jokers";
import type { WeekendJokerView } from "@/lib/weekend-types";

const ICONS: Record<JokerType, LucideIcon> = {
  DRS_DOUBLE: Zap,
  SUPER_SOFT_DNF_SHIELD: Shield,
  UNDERCUT_LATE_SWAP: ArrowLeftRight,
};

const SESSION_SHORT: Record<JokerType, string> = {
  DRS_DOUBLE: "QS · S · Q · C",
  SUPER_SOFT_DNF_SHIELD: "S · C",
  UNDERCUT_LATE_SWAP: "C",
};

const DESCRIPTION: Record<JokerType, string> = {
  DRS_DOUBLE: "Double le sous-total de la séance. Annulable jusqu'à la fermeture.",
  SUPER_SOFT_DNF_SHIELD:
    "Si un pilote de ton podium abandonne, tu gardes la moitié des points de base.",
  UNDERCUT_LATE_SWAP:
    "Change un pilote de ton podium après la fermeture, jusqu'à 5 minutes avant le départ.",
};

const STATE_LABELS: Record<WeekendJokerView["state"], string> = {
  AVAILABLE: "Disponible",
  ACTIVE: "Actif",
  USED: "Utilisé",
  NOT_ALLOWED: "Indisponible",
  WINDOW_CLOSED: "Fermé",
  OTHER_ACTIVE: "Autre joker actif",
  NO_PREDICTION: "Grille requise",
  WAITING_LOCK: "Disponible après la fermeture",
};

function stateTone(state: WeekendJokerView["state"]): string {
  switch (state) {
    case "AVAILABLE":
      return "text-telemetry";
    case "ACTIVE":
      return "text-amber-300";
    case "USED":
      return "text-violet-300";
    case "WAITING_LOCK":
      return "text-amber-200";
    default:
      return "text-textMuted";
  }
}

function errorMessage(result: JokerActionResult): string {
  if (result.ok) return "";
  if (result.error === "RATE_LIMITED") {
    return `Trop de tentatives. Réessaie dans ${result.retryAfterSeconds ?? 60} s.`;
  }
  if (result.error === "UNAUTHENTICATED") {
    return "Ta session a expiré. Reconnecte-toi.";
  }
  if (result.error === "INVALID_INPUT") {
    return "Ce joker ne peut pas être utilisé ici.";
  }
  if (result.error === "INTERNAL") {
    return "Un problème est survenu. Réessaie dans un instant.";
  }
  return JOKER_ERROR_MESSAGES[result.error];
}

export function JokerPanel({
  sessionId,
  jokers,
}: {
  sessionId: string;
  jokers: WeekendJokerView[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<JokerType | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  async function run(
    type: JokerType,
    action: "activate" | "deactivate",
  ) {
    if (busy) return;
    setBusy(type);
    setToast(null);

    const result =
      action === "activate"
        ? await activateJokerAction({ sessionId, type })
        : await deactivateJokerAction({ sessionId, type });

    setBusy(null);

    if (!result.ok) {
      setToast({ id: Date.now(), tone: "error", text: errorMessage(result) });
      return;
    }

    setToast({
      id: Date.now(),
      tone: "success",
      text:
        action === "activate"
          ? `${JOKER_LABELS[type]} activé.`
          : `${JOKER_LABELS[type]} annulé, joker de nouveau disponible.`,
    });
    router.refresh();
  }

  return (
    <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surface p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
          Jokers · 1 par séance
        </h2>
        <span className="font-mono text-[11px] text-textMuted">
          {jokers.length} par saison
        </span>
      </div>

      {jokers.map((joker) => {
        const Icon = ICONS[joker.type];
        const isBusy = busy === joker.type;

        return (
          <div
            key={joker.type}
            className="flex items-center gap-2.5 border-t border-borderSubtle pt-2.5 first:border-t-0 first:pt-0"
          >
            <span
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${
                joker.state === "ACTIVE"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
                  : joker.state === "AVAILABLE"
                    ? "border-telemetry/30 bg-telemetry/10 text-telemetry"
                    : "border-borderSubtle bg-bgMain text-textMuted"
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>

            <div className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-extrabold text-textMain">
                  {JOKER_LABELS[joker.type]}
                </span>
                <span className="rounded border border-borderSubtle px-1.5 py-0.5 font-mono text-[11px] text-textMuted">
                  {SESSION_SHORT[joker.type]}
                </span>
              </span>
              <span className="mt-0.5 block text-[11px] leading-relaxed text-textMuted">
                {joker.type === "UNDERCUT_LATE_SWAP" &&
                joker.state === "ACTIVE" &&
                joker.lateSwapDetail
                  ? `${joker.lateSwapDetail} · irréversible.`
                  : joker.state === "USED" && joker.usedOnSessionLabel
                    ? `Utilisé sur ${joker.usedOnSessionLabel}${
                        joker.usedOnGrandPrixName
                          ? ` · ${joker.usedOnGrandPrixName}`
                          : ""
                      }.`
                    : DESCRIPTION[joker.type]}
              </span>
            </div>

            <div className="flex shrink-0 flex-col items-end gap-1">
              <span
                className={`font-mono text-[11px] font-bold ${stateTone(
                  joker.state,
                )}`}
              >
                {joker.type === "UNDERCUT_LATE_SWAP" && joker.lateSwapOpen
                  ? "Fenêtre ouverte"
                  : STATE_LABELS[joker.state]}
              </span>

              {joker.type === "UNDERCUT_LATE_SWAP" && joker.lateSwapOpen && (
                <span className="font-mono text-[11px] text-violet-300">
                  échange ci-dessous
                </span>
              )}

              {joker.activatable && (
                <button
                  type="button"
                  onClick={() => run(joker.type, "activate")}
                  disabled={busy !== null}
                  className="flex min-h-touch items-center gap-1 rounded-lg border border-telemetry/35 bg-telemetry/10 px-2.5 text-[11px] font-extrabold text-telemetry transition hover:bg-telemetry/15 disabled:opacity-50"
                >
                  {isBusy && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  {isBusy ? "…" : "Activer"}
                </button>
              )}

              {joker.cancelable && (
                <button
                  type="button"
                  onClick={() => run(joker.type, "deactivate")}
                  disabled={busy !== null}
                  className="flex min-h-touch items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 text-[11px] font-extrabold text-rose-200 transition hover:bg-rose-500/15 disabled:opacity-50"
                >
                  {isBusy && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  )}
                  {isBusy ? "…" : "Annuler"}
                </button>
              )}

              {joker.state === "ACTIVE" && !joker.cancelable && (
                <span className="font-mono text-[11px] text-textMuted">
                  irréversible
                </span>
              )}
            </div>
          </div>
        );
      })}

      <p className="border-t border-borderSubtle pt-2 text-[11px] leading-relaxed text-textMuted">
        Un seul joker par séance. Tu peux l&apos;annuler jusqu&apos;à la fermeture
        des pronostics. Si la séance est annulée, il t&apos;est rendu.
      </p>

      <Toast message={toast} onClose={() => setToast(null)} />
    </section>
  );
}
