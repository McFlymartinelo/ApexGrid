"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Flag,
  Loader2,
  Plus,
  RefreshCcw,
  Save,
  Trash2,
} from "lucide-react";

import {
  refreshCircuitInsightsAction,
  saveCircuitGridPenaltiesAction,
  setPaddockDuelAction,
  setSafetyCarResultAction,
} from "@/app/(app)/admin/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import type {
  AdminPaddockView,
  AdminResultView,
} from "@/lib/admin-types";
import type { SessionType } from "@/lib/domain";
import type { WeekendDriver } from "@/lib/weekend-types";

type Busy = "duel" | "safety-car" | "penalties" | "insights" | null;

export function AdminPaddockPanel({
  sessionId,
  sessionType,
  drivers,
  paddock,
  events,
}: {
  sessionId: string;
  sessionType: SessionType;
  drivers: WeekendDriver[];
  paddock: AdminPaddockView;
  events: AdminResultView["events"];
}) {
  const router = useRouter();
  const activeDrivers = useMemo(
    () => drivers.filter((driver) => driver.isActive),
    [drivers],
  );
  const teams = useMemo(
    () => [...new Set(activeDrivers.map((driver) => driver.teamName))].sort((a, b) => a.localeCompare(b, "fr")),
    [activeDrivers],
  );
  const driverByExternal = useMemo(
    () => new Map(activeDrivers.map((driver) => [driver.externalId, driver])),
    [activeDrivers],
  );

  const [team, setTeam] = useState(paddock.duel?.teamName ?? "");
  const [driverA, setDriverA] = useState(
    paddock.duel?.driverAExternalId ?? "",
  );
  const [driverB, setDriverB] = useState(
    paddock.duel?.driverBExternalId ?? "",
  );
  const [penalties, setPenalties] = useState(
    paddock.insights?.gridPenalties ?? [],
  );
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    setTeam(paddock.duel?.teamName ?? "");
    setDriverA(paddock.duel?.driverAExternalId ?? "");
    setDriverB(paddock.duel?.driverBExternalId ?? "");
  }, [
    sessionId,
    paddock.duel?.driverAExternalId,
    paddock.duel?.driverBExternalId,
    paddock.duel?.teamName,
  ]);

  useEffect(() => {
    setPenalties(paddock.insights?.gridPenalties ?? []);
  }, [sessionId, paddock.insights?.gridPenalties]);

  const teamDrivers = useMemo(
    () => activeDrivers.filter((driver) => driver.teamName === team),
    [activeDrivers, team],
  );

  async function run(
    kind: Exclude<Busy, null>,
    fn: () => Promise<{ ok: boolean; message?: string; error?: string }>,
  ) {
    setError(null);
    setBusy(kind);
    const outcome = await fn();
    setBusy(null);
    if (!outcome.ok) {
      setError(outcome.message ?? outcome.error ?? "Erreur.");
      return;
    }
    setToast({
      id: Date.now(),
      tone: "success",
      text: outcome.message ?? "Action effectuée.",
    });
    router.refresh();
  }

  const isRace = sessionType === "RACE";
  const duelReady =
    isRace &&
    paddock.editable &&
    team !== "" &&
    driverA !== "" &&
    driverB !== "" &&
    driverA !== driverB;

  function onTeamChange(nextTeam: string) {
    setTeam(nextTeam);
    const candidates = activeDrivers.filter(
      (driver) => driver.teamName === nextTeam,
    );
    setDriverA(candidates[0]?.externalId ?? "");
    setDriverB(candidates[1]?.externalId ?? "");
  }

  return (
    <section className="space-y-4 rounded-2xl border border-violet-500/25 bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-extrabold text-textMain">
            <Flag className="h-4 w-4 text-violet-300" aria-hidden="true" />
            Paddock & contexte
          </h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-textMuted">
            Duel de coéquipiers, Safety Car manuelle et pénalités de grille.
          </p>
        </div>
        {paddock.circuitKey && (
          <span className="rounded-lg border border-borderSubtle bg-bgMain px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
            {paddock.circuitKey}
          </span>
        )}
      </div>

      {isRace && (
        <div className="rounded-xl border border-borderSubtle bg-bgMain p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-textMain">
              Duel de coéquipiers
            </span>
            <span className="font-mono text-[11px] text-textMuted">
              {paddock.editable ? "modifiable" : "figé"}
            </span>
          </div>

          {paddock.duel ? (
            <p className="mt-1 text-[11px] text-textMuted">
              Actuel :{" "}
              <strong className="text-textMain">
                {driverByExternal.get(paddock.duel.driverAExternalId)?.code ??
                  paddock.duel.driverAExternalId}
              </strong>{" "}
              vs{" "}
              <strong className="text-textMain">
                {driverByExternal.get(paddock.duel.driverBExternalId)?.code ??
                  paddock.duel.driverBExternalId}
              </strong>{" "}
              · {paddock.duel.teamName}
            </p>
          ) : (
            <p className="mt-1 text-[11px] text-amber-300">
              Aucun duel généré pour cette course.
            </p>
          )}

          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <label className="flex flex-col gap-1 text-[11px] font-bold text-textMuted">
              Écurie
              <select
                value={team}
                onChange={(event) => onTeamChange(event.target.value)}
                disabled={!paddock.editable || busy !== null}
                className="min-h-touch rounded-xl border border-borderSubtle bg-surface px-2 text-xs font-normal text-textMain focus:border-telemetry focus:outline-none disabled:opacity-50"
              >
                <option value="">—</option>
                {teams.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>

            {(
              [
                ["Pilote A", driverA, setDriverA],
                ["Pilote B", driverB, setDriverB],
              ] as const
            ).map(([label, value, setter]) => (
              <label
                key={label}
                className="flex flex-col gap-1 text-[11px] font-bold text-textMuted"
              >
                {label}
                <select
                  value={value}
                  onChange={(event) => setter(event.target.value)}
                  disabled={!paddock.editable || busy !== null || !team}
                  className="min-h-touch rounded-xl border border-borderSubtle bg-surface px-2 text-xs font-normal text-textMain focus:border-telemetry focus:outline-none disabled:opacity-50"
                >
                  <option value="">—</option>
                  {teamDrivers.map((driver) => (
                    <option key={driver.externalId} value={driver.externalId}>
                      {driver.code} — {driver.fullName}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              run("duel", () =>
                setPaddockDuelAction({
                  sessionId,
                  driverAExternalId: driverA,
                  driverBExternalId: driverB,
                }),
              )
            }
            disabled={!duelReady || busy !== null}
            className="mt-2 flex min-h-touch items-center gap-2 rounded-xl bg-racingRed px-3.5 text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
          >
            {busy === "duel" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            Enregistrer le duel
          </button>
        </div>
      )}

      {isRace && (
        <div className="rounded-xl border border-borderSubtle bg-bgMain p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-textMain">
              Résultat Safety Car
            </span>
            <span className="font-mono text-[11px] text-textMuted">
              {events
                ? `${events.safetyCarDeployed ? "Oui" : "Non"} · ${events.source}`
                : "en attente"}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Saisie manuelle de repli : la valeur est conservée même si le worker
            relit Jolpica ensuite.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                run("safety-car", () =>
                  setSafetyCarResultAction({
                    sessionId,
                    safetyCarDeployed: true,
                  }),
                )
              }
              disabled={busy !== null}
              className="min-h-touch rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 text-xs font-extrabold text-rose-200 transition hover:bg-rose-500/15 disabled:opacity-50"
            >
              Safety Car : oui
            </button>
            <button
              type="button"
              onClick={() =>
                run("safety-car", () =>
                  setSafetyCarResultAction({
                    sessionId,
                    safetyCarDeployed: false,
                  }),
                )
              }
              disabled={busy !== null}
              className="min-h-touch rounded-xl border border-borderSubtle bg-surface px-3.5 text-xs font-bold text-textMain transition hover:bg-surfaceAlt disabled:opacity-50"
            >
              Safety Car : non
            </button>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-borderSubtle bg-bgMain p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-textMain">
            Pénalités de grille connues
          </span>
          <button
            type="button"
            onClick={() =>
              run("insights", () => refreshCircuitInsightsAction(sessionId))
            }
            disabled={busy !== null || !paddock.circuitKey}
            className="flex min-h-touch items-center gap-1.5 rounded-xl border border-borderSubtle bg-surface px-3 text-[11px] font-bold text-textMain transition hover:bg-surfaceAlt disabled:opacity-50"
          >
            {busy === "insights" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCcw className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Rafraîchir les insights
          </button>
        </div>

        <div className="mt-2 space-y-1.5">
          {penalties.map((penalty, index) => (
            <div key={`${penalty.driverExternalId}-${index}`} className="flex gap-1.5">
              <select
                value={penalty.driverExternalId}
                onChange={(event) =>
                  setPenalties((current) =>
                    current.map((entry, entryIndex) =>
                      entryIndex === index
                        ? { ...entry, driverExternalId: event.target.value }
                        : entry,
                    ),
                  )
                }
                className="min-h-touch w-32 shrink-0 rounded-lg border border-borderSubtle bg-surface px-2 text-xs text-textMain focus:border-telemetry focus:outline-none"
              >
                {activeDrivers.map((driver) => (
                  <option key={driver.externalId} value={driver.externalId}>
                    {driver.code}
                  </option>
                ))}
              </select>
              <input
                value={penalty.label}
                onChange={(event) =>
                  setPenalties((current) =>
                    current.map((entry, entryIndex) =>
                      entryIndex === index
                        ? { ...entry, label: event.target.value }
                        : entry,
                    ),
                  )
                }
                placeholder="Ex. +5 places (moteur)"
                className="min-h-touch min-w-0 flex-1 rounded-lg border border-borderSubtle bg-surface px-2 text-xs text-textMain placeholder-textMuted focus:border-telemetry focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  setPenalties((current) =>
                    current.filter((_, entryIndex) => entryIndex !== index),
                  )
                }
                className="grid min-h-touch w-10 shrink-0 place-items-center rounded-lg border border-borderSubtle bg-surface text-textMuted transition hover:text-rose-300"
                aria-label="Supprimer la pénalité"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={() =>
              setPenalties((current) => [
                ...current,
                {
                  driverExternalId: activeDrivers[0]?.externalId ?? "",
                  label: "",
                },
              ])
            }
            className="flex min-h-touch items-center gap-1.5 rounded-xl border border-borderSubtle bg-surface px-3 text-[11px] font-bold text-textMuted transition hover:text-textMain"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Ajouter une pénalité
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            run("penalties", () =>
              saveCircuitGridPenaltiesAction({
                sessionId,
                penalties: penalties
                  .filter((penalty) => penalty.label.trim() !== "")
                  .map((penalty) => ({
                    driverExternalId: penalty.driverExternalId,
                    label: penalty.label.trim(),
                  })),
              }),
            )
          }
          disabled={busy !== null}
          className="mt-2 flex min-h-touch items-center gap-2 rounded-xl bg-racingRed px-3.5 text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
        >
          {busy === "penalties" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          Enregistrer les pénalités
        </button>

        <div className="mt-3 border-t border-borderSubtle pt-2 text-[11px] text-textMuted">
          <p>
            Vainqueurs :{" "}
            <strong className="text-textMain">
              {paddock.insights?.lastWinners.length
                ? paddock.insights.lastWinners
                    .map((winner) => `${winner.year} ${winner.driverName}`)
                    .join(" · ")
                : "n/d"}
            </strong>
          </p>
          <p className="mt-0.5">
            Taux de Safety Car :{" "}
            <strong className="text-textMain">
              {paddock.insights &&
              paddock.insights.safetyCarRatePct !== null
                ? `${paddock.insights.safetyCarRatePct} %`
                : "n/d"}
            </strong>
          </p>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] leading-relaxed text-rose-200"
        >
          {error}
        </p>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </section>
  );
}
