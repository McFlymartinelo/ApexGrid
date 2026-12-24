"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Info, Sparkles } from "lucide-react";

import { savePaddockPicksAction } from "@/app/(app)/grid/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import type { PaddockDnfBucket } from "@/lib/domain";
import type { PaddockDraft, SavePaddockResult } from "@/lib/paddock-write";
import type {
  WeekendDriver,
  WeekendPaddockView,
} from "@/lib/weekend-types";

const BUCKET_LABELS: Record<PaddockDnfBucket, string> = {
  "0_1": "0 – 1",
  "2_3": "2 – 3",
  "4_PLUS": "4 +",
};

const PADDOCK_ERRORS: Record<
  Extract<SavePaddockResult, { ok: false }>["error"],
  string
> = {
  UNAUTHENTICATED: "Ta session a expiré. Reconnecte-toi.",
  INVALID_INPUT: "Choix invalide.",
  SESSION_NOT_FOUND: "Cette course est introuvable.",
  RATE_LIMITED: "Trop de changements. Réessaie dans une minute.",
  STATUS_NOT_OPEN: "Trop tard, les réponses sont fermées.",
  LOCK_TIME_REACHED: "Trop tard, les réponses viennent de fermer.",
  ODDS_NOT_PUBLISHED: "Les cotes ne sont pas encore publiées.",
  NOT_RACE: "Les Paris Paddock ne concernent que la course.",
  NO_DUEL: "Aucun duel n'est défini pour cette course.",
  INVALID_DUEL_DRIVER: "Ce pilote ne fait pas partie du duel.",
  INTERNAL: "Un problème est survenu. Réessaie dans un instant.",
};

function selectedClass(selected: boolean): string {
  return selected
    ? "border-telemetry/60 bg-telemetry/10 text-telemetry"
    : "border-borderSubtle bg-bgMain text-textMuted hover:border-textMuted/40";
}

function percentage(count: number, total: number): number {
  return total > 0 ? Math.round((count * 100) / total) : 0;
}

export function PaddockSection({
  sessionId,
  paddock,
  drivers,
  editable,
}: {
  sessionId: string;
  paddock: WeekendPaddockView;
  drivers: WeekendDriver[];
  editable: boolean;
}) {
  const router = useRouter();
  const initial: PaddockDraft = paddock.pick
    ? {
        duelDriverExternalId: paddock.pick.duelDriverExternalId,
        safetyCarDeployed: paddock.pick.safetyCarDeployed,
        dnfBucket: paddock.pick.dnfBucket,
      }
    : {
        duelDriverExternalId: null,
        safetyCarDeployed: null,
        dnfBucket: null,
      };

  const [picks, setPicks] = useState<PaddockDraft>(initial);
  const [saving, setSaving] = useState<"duel" | "sc" | "dnf" | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const driversByExternal = useMemo(
    () => new Map(drivers.map((driver) => [driver.externalId, driver])),
    [drivers],
  );
  const canEdit = editable && paddock.canEdit;

  async function save(
    next: PaddockDraft,
    key: "duel" | "sc" | "dnf",
  ) {
    if (!canEdit || saving) return;
    const previous = picks;
    setPicks(next);
    setSaving(key);
    setError(null);

    const result = await savePaddockPicksAction({
      sessionId,
      duelDriverExternalId: next.duelDriverExternalId,
      safetyCarDeployed: next.safetyCarDeployed,
      dnfBucket: next.dnfBucket,
    });
    setSaving(null);

    if (!result.ok) {
      setPicks(previous);
      setError(PADDOCK_ERRORS[result.error]);
      return;
    }

    setToast({
      id: Date.now(),
      tone: "success",
      text: "Paris Paddock enregistrés.",
    });
    router.refresh();
  }

  const duelA = paddock.duel
    ? driversByExternal.get(paddock.duel.driverAExternalId)
    : undefined;
  const duelB = paddock.duel
    ? driversByExternal.get(paddock.duel.driverBExternalId)
    : undefined;

  const distribution = paddock.revealed ? paddock.distribution : null;
  const answered = distribution?.answered ?? 0;
  const duelTotal =
    distribution?.duel.reduce((sum, entry) => sum + entry.count, 0) ?? 0;
  const safetyCarTotal =
    distribution?.safetyCar.reduce((sum, entry) => sum + entry.count, 0) ?? 0;
  const dnfTotal =
    distribution?.dnfBucket.reduce((sum, entry) => sum + entry.count, 0) ?? 0;

  return (
    <section className="space-y-3 rounded-2xl border border-violet-500/25 bg-surface p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-violet-200">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Paris Paddock
        </h2>
        <span className="font-mono text-[11px] text-textMuted">
          10 à 20 pts · bonus de rareté
        </span>
      </div>

      {!canEdit && (
        <p className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
          Les réponses sont fermées pour cette course.
        </p>
      )}

      <div className="space-y-2">
        <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-[11px] font-bold text-textMain">
              1. Duel coéquipiers
            </span>
            {paddock.duel && (
              <span className="font-mono text-[11px] text-textMuted">
                {paddock.duel.teamName}
              </span>
            )}
          </div>
          {duelA && duelB ? (
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {[duelA, duelB].map((driver) => {
                const selected =
                  picks.duelDriverExternalId === driver.externalId;
                return (
                  <button
                    key={driver.externalId}
                    type="button"
                    onClick={() =>
                      save(
                        {
                          ...picks,
                          duelDriverExternalId: selected
                            ? null
                            : driver.externalId,
                        },
                        "duel",
                      )
                    }
                    disabled={!canEdit || saving !== null}
                    className={`flex min-h-touch items-center gap-2 rounded-lg border px-2.5 text-left text-[11px] transition disabled:opacity-50 ${selectedClass(selected)}`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: driver.teamColorHex }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block font-mono font-bold">
                        {driver.code}
                      </span>
                      <span className="block truncate text-[10px] opacity-80">
                        {driver.fullName}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="mt-1.5 text-[11px] text-textMuted">
              Duel non disponible pour cette course.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5">
          <span className="text-[11px] font-bold text-textMain">
            2. Safety Car réelle
          </span>
          <span className="ml-1 text-[10px] text-textMuted">
            (les VSC ne comptent pas)
          </span>
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            {([true, false] as const).map((value) => {
              const selected = picks.safetyCarDeployed === value;
              return (
                <button
                  key={String(value)}
                  type="button"
                  onClick={() =>
                    save(
                      {
                        ...picks,
                        safetyCarDeployed: selected ? null : value,
                      },
                      "sc",
                    )
                  }
                  disabled={!canEdit || saving !== null}
                  className={`min-h-touch rounded-lg border text-[11px] font-bold transition disabled:opacity-50 ${selectedClass(selected)}`}
                >
                  {value ? "Oui" : "Non"}
                </button>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5">
          <span className="text-[11px] font-bold text-textMain">
            3. Nombre d&apos;abandons
          </span>
          <span className="ml-1 text-[10px] text-textMuted">
            DNF, DNS ou DSQ
          </span>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            {(
              Object.entries(BUCKET_LABELS) as [PaddockDnfBucket, string][]
            ).map(([bucket, label]) => {
              const selected = picks.dnfBucket === bucket;
              return (
                <button
                  key={bucket}
                  type="button"
                  onClick={() =>
                    save(
                      {
                        ...picks,
                        dnfBucket: selected ? null : bucket,
                      },
                      "dnf",
                    )
                  }
                  disabled={!canEdit || saving !== null}
                  className={`min-h-touch rounded-lg border text-[11px] font-bold transition disabled:opacity-50 ${selectedClass(selected)}`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-textMuted">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Clique à nouveau sur un choix pour l&apos;effacer. Une bonne réponse
        rapporte 10 à 20 pts selon la rareté de ton choix.
      </p>

      <details className="group rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5">
        <summary className="flex min-h-touch cursor-pointer list-none items-center justify-between gap-2 text-[11px] font-bold text-textMain">
          Contexte du circuit
          <ChevronDown
            className="h-4 w-4 text-textMuted transition group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="mt-2 space-y-2 border-t border-borderSubtle pt-2 text-[11px]">
          <div>
            <span className="font-bold text-textMuted">
              3 derniers vainqueurs
            </span>
            {paddock.insights?.lastWinners.length ? (
              <ul className="mt-0.5 space-y-0.5 text-textMain">
                {paddock.insights.lastWinners.map((winner) => (
                  <li key={`${winner.year}-${winner.round ?? 0}`}>
                    <span className="font-mono text-textMuted">
                      {winner.year}
                    </span>{" "}
                    · {winner.driverName}
                    <span className="text-textMuted">
                      {" "}
                      ({winner.teamName ?? "n/d"})
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-textMuted">n/d</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-textMuted">
              Taux de Safety Car
            </span>
            <span className="font-mono font-bold text-textMain">
              {paddock.insights &&
              paddock.insights.safetyCarRatePct !== null
                ? `${paddock.insights.safetyCarRatePct} %`
                : "n/d"}
            </span>
          </div>

          <div>
            <span className="font-bold text-textMuted">
              Pénalités de grille connues
            </span>
            {paddock.insights?.gridPenalties.length ? (
              <ul className="mt-0.5 space-y-0.5 text-textMain">
                {paddock.insights.gridPenalties.map((penalty) => (
                  <li key={`${penalty.driverExternalId}-${penalty.label}`}>
                    <span className="font-mono font-bold">
                      {driversByExternal.get(penalty.driverExternalId)?.code ??
                        penalty.driverExternalId}
                    </span>{" "}
                    — {penalty.label}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-0.5 text-textMuted">n/d</p>
            )}
          </div>
        </div>
      </details>

      {distribution && (
        <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-textMain">
              Réponses des joueurs
            </span>
            <span className="font-mono text-textMuted">
              {answered} réponse{answered > 1 ? "s" : ""}
            </span>
          </div>
          {answered === 0 ? (
            <p className="mt-1 text-textMuted">Aucune réponse pour l&apos;instant.</p>
          ) : (
            <div className="mt-1.5 space-y-1 text-textMuted">
              {distribution.duel.length > 0 && (
                <p>
                  Duel ·{" "}
                  {distribution.duel
                    .map(
                      (entry) =>
                        `${driversByExternal.get(entry.driverExternalId)?.code ?? entry.driverExternalId} ${percentage(entry.count, duelTotal)} %`,
                    )
                    .join(" · ")}
                </p>
              )}
              {distribution.safetyCar.length > 0 && (
                <p>
                  Safety Car ·{" "}
                  {distribution.safetyCar
                    .map(
                      (entry) =>
                        `${entry.deployed ? "Oui" : "Non"} ${percentage(entry.count, safetyCarTotal)} %`,
                    )
                    .join(" · ")}
                </p>
              )}
              {distribution.dnfBucket.length > 0 && (
                <p>
                  Abandons ·{" "}
                  {distribution.dnfBucket
                    .map(
                      (entry) =>
                        `${BUCKET_LABELS[entry.bucket]} ${percentage(entry.count, dnfTotal)} %`,
                    )
                    .join(" · ")}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {!paddock.revealed && (
        <p className="text-[10px] leading-relaxed text-textMuted">
          Les choix des autres joueurs seront visibles après le verrouillage de
          la course.
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
        >
          {error}
        </p>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </section>
  );
}
