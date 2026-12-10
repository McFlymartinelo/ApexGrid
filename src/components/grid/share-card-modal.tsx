"use client";

import { useEffect, useState } from "react";
import {
  Download,
  Loader2,
  Share2,
  TriangleAlert,
  X,
} from "lucide-react";

import { Toast, type ToastMessage } from "@/components/ui/toast";

type Format = "portrait" | "square";

export function ShareCardModal({
  sessionId,
  hasPrediction,
  beforeReveal,
  leagueId,
}: {
  sessionId: string;
  hasPrediction: boolean;
  beforeReveal: boolean;
  leagueId?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<Format>("portrait");
  const [loading, setLoading] = useState<"share" | "download" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function apiUrl(selected: Format): string {
    const params = new URLSearchParams({ format: selected });
    if (leagueId) params.set("league", leagueId);
    return `/api/share/grid/${sessionId}?${params.toString()}`;
  }

  async function fetchImageBlob(selected: Format): Promise<Blob> {
    const response = await fetch(apiUrl(selected), {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(
        response.status === 401
          ? "Session expirée. Reconnecte-toi."
          : response.status === 429
            ? "Trop de générations d'image. Réessaie plus tard."
            : "Impossible de générer la carte.",
      );
    }
    return response.blob();
  }

  function fileName(): string {
    return `apex-grid-${sessionId.slice(0, 8)}-${format}.png`;
  }

  async function download() {
    if (loading) return;
    setLoading("download");
    setToast(null);
    try {
      const blob = await fetchImageBlob(format);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName();
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setToast({ id: Date.now(), tone: "success", text: "Carte téléchargée." });
    } catch (error) {
      setToast({
        id: Date.now(),
        tone: "error",
        text: error instanceof Error ? error.message : "Erreur inattendue.",
      });
    } finally {
      setLoading(null);
    }
  }

  async function share() {
    if (beforeReveal && !confirming) {
      setConfirming(true);
      return;
    }

    if (loading) return;
    setLoading("share");
    setToast(null);

    try {
      const blob = await fetchImageBlob(format);
      const file = new File([blob], fileName(), { type: "image/png" });
      const canShare =
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] });

      setConfirming(false);

      if (canShare) {
        await navigator.share({
          files: [file],
          title: "Ma grille APEX GRID",
          text: "Ma grille de pronostics — APEX GRID",
        });
        setToast({
          id: Date.now(),
          tone: "success",
          text: "Carte prête à partager.",
        });
      } else {
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = fileName();
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
        setToast({
          id: Date.now(),
          tone: "success",
          text: "Partage natif indisponible : carte téléchargée.",
        });
      }
    } catch (error) {
      setToast({
        id: Date.now(),
        tone: "error",
        text:
          error instanceof DOMException && error.name === "AbortError"
            ? "Partage annulé."
            : error instanceof Error
              ? error.message
              : "Erreur inattendue.",
      });
    } finally {
      setLoading(null);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setConfirming(false);
        }}
        disabled={!hasPrediction}
        className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-bgMain text-sm font-extrabold text-textMain transition hover:bg-surfaceAlt disabled:opacity-50"
      >
        <Share2 className="h-4 w-4" aria-hidden="true" />
        Carte de grille
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-6"
          role="presentation"
          onClick={() => setOpen(false)}
        >
          <dialog
            open
            aria-modal="true"
            aria-label="Carte de grille"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-borderSubtle bg-surface p-4 text-textMain shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold">Carte de grille</h2>
                <p className="mt-0.5 text-[11px] text-textMuted">
                  Aperçu généré côté serveur · le PNG appartient à toi seul.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer"
                className="grid h-9 w-9 place-items-center rounded-lg border border-borderSubtle bg-bgMain text-textMuted"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 flex gap-1.5">
              {(
                [
                  ["portrait", "Portrait · 1080 × 1350"],
                  ["square", "Carré · 1080 × 1080"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setFormat(value)}
                  className={`min-h-touch flex-1 rounded-lg border px-2 font-mono text-[11px] font-bold transition ${
                    format === value
                      ? "border-telemetry bg-telemetry/10 text-telemetry"
                      : "border-borderSubtle bg-bgMain text-textMuted"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-3 overflow-hidden rounded-xl border border-borderSubtle bg-bgMain">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={format}
                src={apiUrl(format)}
                alt="Aperçu de la carte de grille APEX GRID"
                className={`h-auto w-full object-contain ${
                  format === "square" ? "aspect-square" : "aspect-[4/5]"
                }`}
              />
            </div>

            {confirming && (
              <div className="mt-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
                <div className="flex items-start gap-2">
                  <TriangleAlert
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-300"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-[11px] font-extrabold text-amber-100">
                      Partager révèle ta grille
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-amber-200/85">
                      Avant le verrouillage, l&apos;image montre tes pilotes et
                      tes jokers à toute personne qui la reçoit.
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex gap-2">
                  <button
                    type="button"
                    onClick={share}
                    disabled={loading !== null}
                    className="min-h-touch flex-1 rounded-lg bg-amber-500 text-[11px] font-extrabold text-amber-950 disabled:opacity-50"
                  >
                    Confirmer le partage
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirming(false)}
                    className="min-h-touch flex-1 rounded-lg border border-borderSubtle bg-bgMain text-[11px] font-bold text-textMuted"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={share}
                disabled={loading !== null}
                className="flex min-h-touch flex-1 items-center justify-center gap-2 rounded-xl bg-telemetry text-xs font-extrabold text-[#07120F] transition hover:opacity-90 disabled:opacity-50"
              >
                {loading === "share" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Share2 className="h-4 w-4" aria-hidden="true" />
                )}
                Partager
              </button>
              <button
                type="button"
                onClick={download}
                disabled={loading !== null}
                className="flex min-h-touch flex-1 items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-bgMain text-xs font-extrabold text-textMain transition hover:bg-surfaceAlt disabled:opacity-50"
              >
                {loading === "download" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="h-4 w-4" aria-hidden="true" />
                )}
                Télécharger
              </button>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-textMuted">
              Aucun logo F1, aucun e-mail. Si le partage natif n&apos;est pas
              disponible, le PNG est téléchargé à la place.
            </p>

            <Toast message={toast} onClose={() => setToast(null)} />
          </dialog>
        </div>
      )}
    </>
  );
}
