"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  RefreshCcw,
  RotateCcw,
  Save,
  ShieldCheck,
  Undo2,
} from "lucide-react";

import {
  fetchResultsAction,
  forceRecalcAction,
  refundSessionJokersAction,
  reopenAndRecalcAction,
  saveManualResultAction,
  setFinalAction,
} from "@/app/(app)/admin/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import type { AdminResultView } from "@/lib/admin-types";
import { isQualifyingSession, type SessionType } from "@/lib/domain";
import type { WeekendDriver } from "@/lib/weekend-types";

type Busy =
  | "save"
  | "recalc"
  | "fetch"
  | "final"
  | "reopen"
  | "refund"
  | null;

/** `max_verstappen` → `VER` when no driver row can provide the real code. */
function fallbackDriverCode(externalId: string): string {
  const cleaned = externalId.replace(/[^a-z0-9]/gi, "");
  return (cleaned.slice(0, 3) || "???").toUpperCase();
}

export function AdminResultPanel({
  sessionId,
  sessionType,
  status,
  drivers,
  result,
  scoreCount,
}: {
  sessionId: string;
  sessionType: SessionType;
  status: string;
  drivers: WeekendDriver[];
  result: AdminResultView | null;
  scoreCount: number;
}) {
  const router = useRouter();
  const [p1, setP1] = useState(result?.podium[0] ?? "");
  const [p2, setP2] = useState(result?.podium[1] ?? "");
  const [p3, setP3] = useState(result?.podium[2] ?? "");
  const [pole, setPole] = useState(result?.pole ?? "");
  const [fastestLap, setFastestLap] = useState(result?.fastestLap ?? "");
  const [dnf, setDnf] = useState<string[]>(result?.dnf ?? []);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    setP1(result?.podium[0] ?? "");
    setP2(result?.podium[1] ?? "");
    setP3(result?.podium[2] ?? "");
    setPole(result?.pole ?? "");
    setFastestLap(result?.fastestLap ?? "");
    setDnf(result?.dnf ?? []);
  }, [result]);

  useEffect(() => {
    const forbidden = new Set([p1, p2, p3, fastestLap]);
    setDnf((current) =>
      current.filter((driverId) => !forbidden.has(driverId)),
    );
  }, [p1, p2, p3, fastestLap]);

  // A stored result may reference a driver that the season list does not
  // contain (e.g. `max_verstappen` after a partial sync). Keep it visible and
  // selectable instead of leaking the raw Jolpica id into the UI.
  const driverOptions = useMemo(() => {
    const known = new Set(drivers.map((driver) => driver.externalId));
    const extras: WeekendDriver[] = [];
    const referenced = [
      ...(result?.podium ?? []),
      result?.pole ?? null,
      result?.fastestLap ?? null,
      ...(result?.dnf ?? []),
    ];
    for (const externalId of referenced) {
      if (!externalId || known.has(externalId)) continue;
      known.add(externalId);
      extras.push({
        id: `missing:${externalId}`,
        externalId,
        code: fallbackDriverCode(externalId),
        number: null,
        fullName: externalId,
        teamName: "Référentiel incomplet",
        teamColorHex: "#94A3B8",
        headshotUrl: null,
        isActive: false,
      });
    }
    return extras.length > 0 ? [...drivers, ...extras] : drivers;
  }, [drivers, result]);

  const optionsByExternal = useMemo(
    () =>
      new Map(driverOptions.map((driver) => [driver.externalId, driver])),
    [driverOptions],
  );

  function driverCode(externalId: string | null): string {
    if (!externalId) return "—";
    return (
      optionsByExternal.get(externalId)?.code ?? fallbackDriverCode(externalId)
    );
  }
  const podium = [p1, p2, p3];
  const distinctPodium =
    p1 !== "" && p2 !== "" && p3 !== "" && new Set(podium).size === 3;
  const supportsPole = !isQualifyingSession(sessionType);
  const supportsFastestLap = sessionType === "RACE";
  const supportsDnf = !isQualifyingSession(sessionType);

  function toggleDnf(driverId: string) {
    if (podium.includes(driverId) || driverId === fastestLap) return;
    setDnf((current) =>
      current.includes(driverId)
        ? current.filter((id) => id !== driverId)
        : [...current, driverId],
    );
  }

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

  async function handleSave() {
    await run("save", () =>
      saveManualResultAction({
        sessionId,
        p1,
        p2,
        p3,
        pole: supportsPole && pole ? pole : null,
        fastestLap: supportsFastestLap && fastestLap ? fastestLap : null,
        dnf: supportsDnf ? dnf : [],
      }),
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-textMain">
            2. Résultats et scores
          </h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-textMuted">
            {result
              ? `Dernier résultat ${result.source} · hash ${result.hash.slice(0, 12)}… · ${scoreCount} grille(s) scorée(s).`
              : "Aucun résultat enregistré pour cette séance."}
          </p>
        </div>
        <span className="rounded-lg border border-borderSubtle bg-bgMain px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
          {status}
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        {(
          [
            ["P1", p1, setP1],
            ["P2", p2, setP2],
            ["P3", p3, setP3],
          ] as const
        ).map(([label, value, setter]) => (
          <label
            key={label}
            className="flex flex-col gap-1 text-[11px] font-bold text-textMuted"
          >
            {label} officiel
            <select
              value={value}
              onChange={(event) => setter(event.target.value)}
              className="min-h-touch rounded-xl border border-borderSubtle bg-bgMain px-2 text-xs font-normal text-textMain focus:border-telemetry focus:outline-none"
            >
              <option value="">—</option>
              {driverOptions.map((driver) => (
                <option key={driver.externalId} value={driver.externalId}>
                  {driver.code} — {driver.fullName}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        {supportsPole && (
          <label className="flex flex-col gap-1 text-[11px] font-bold text-textMuted">
            Pole (shootout / qualifications)
            <select
              value={pole}
              onChange={(event) => setPole(event.target.value)}
              className="min-h-touch rounded-xl border border-borderSubtle bg-bgMain px-2 text-xs font-normal text-textMain focus:border-telemetry focus:outline-none"
            >
              <option value="">—</option>
              {driverOptions.map((driver) => (
                <option key={driver.externalId} value={driver.externalId}>
                  {driver.code} — {driver.fullName}
                </option>
              ))}
            </select>
          </label>
        )}
        {supportsFastestLap && (
          <label className="flex flex-col gap-1 text-[11px] font-bold text-textMuted">
            Meilleur tour (finisher)
            <select
              value={fastestLap}
              onChange={(event) => setFastestLap(event.target.value)}
              className="min-h-touch rounded-xl border border-borderSubtle bg-bgMain px-2 text-xs font-normal text-textMain focus:border-telemetry focus:outline-none"
            >
              <option value="">—</option>
              {driverOptions.map((driver) => (
                <option key={driver.externalId} value={driver.externalId}>
                  {driver.code} — {driver.fullName}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {supportsDnf && (
        <div>
          <span className="text-[11px] font-bold text-textMuted">
            Non-finishers (DNF / DNS / DSQ)
          </span>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {driverOptions.map((driver) => {
              const disabled =
                podium.includes(driver.externalId) ||
                driver.externalId === fastestLap;
              return (
                <label
                  key={driver.externalId}
                  className={`flex min-h-touch items-center gap-2 rounded-lg border px-2.5 text-[11px] ${
                    dnf.includes(driver.externalId)
                      ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                      : "border-borderSubtle bg-bgMain text-textMuted"
                  } ${disabled ? "opacity-40" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={dnf.includes(driver.externalId)}
                    disabled={disabled}
                    onChange={() => toggleDnf(driver.externalId)}
                    className="accent-rose-500"
                  />
                  <span className="font-mono font-bold">
                    {driver.code}
                  </span>
                  <span className="truncate">{driver.teamName}</span>
                </label>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={busy !== null || !distinctPodium}
          className="flex min-h-touch items-center gap-2 rounded-xl bg-racingRed px-3.5 text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
        >
          {busy === "save" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="h-4 w-4" aria-hidden="true" />
          )}
          Enregistrer le résultat manuel
        </button>
        <button
          type="button"
          onClick={() =>
            run("recalc", () => forceRecalcAction(sessionId))
          }
          disabled={busy !== null}
          className="flex min-h-touch items-center gap-2 rounded-xl border border-borderSubtle bg-bgMain px-3.5 text-xs font-bold text-textMain transition hover:bg-surfaceAlt disabled:opacity-50"
        >
          {busy === "recalc" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCcw className="h-4 w-4" aria-hidden="true" />
          )}
          Forcer recalcul
        </button>
        <button
          type="button"
          onClick={() =>
            run("fetch", () => fetchResultsAction(sessionId))
          }
          disabled={busy !== null}
          className="flex min-h-touch items-center gap-2 rounded-xl border border-borderSubtle bg-bgMain px-3.5 text-xs font-bold text-textMain transition hover:bg-surfaceAlt disabled:opacity-50"
        >
          {busy === "fetch" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RefreshCcw className="h-4 w-4" aria-hidden="true" />
          )}
          Récupérer Jolpica
        </button>
        <button
          type="button"
          onClick={() => run("final", () => setFinalAction(sessionId))}
          disabled={busy !== null}
          className="flex min-h-touch items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 text-xs font-extrabold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
        >
          {busy === "final" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          )}
          Passer en FINAL
        </button>
        {status === "FINAL" && (
          <button
            type="button"
            onClick={() =>
              run("reopen", () => reopenAndRecalcAction(sessionId))
            }
            disabled={busy !== null}
            className="flex min-h-touch items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 text-xs font-extrabold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
          >
            {busy === "reopen" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            )}
            Rouvrir et recalculer
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            run("refund", () => refundSessionJokersAction(sessionId))
          }
          disabled={busy !== null}
          className="flex min-h-touch items-center gap-2 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3.5 text-xs font-bold text-violet-200 transition hover:bg-violet-500/15 disabled:opacity-50"
        >
          {busy === "refund" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Undo2 className="h-4 w-4" aria-hidden="true" />
          )}
          Rendre les jokers
        </button>
      </div>

      {!distinctPodium && (
        <p className="text-[11px] text-amber-300">
          Choisis trois pilotes distincts pour le podium officiel.
        </p>
      )}

      {result && (
        <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 font-mono text-[11px] text-textMuted">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <span>
              Podium :{" "}
              <strong className="text-textMain">
                {result.podium.map((id) => driverCode(id)).join(" • ")}
              </strong>
            </span>
            <span>
              Pole :{" "}
              <strong className="text-textMain">
                {driverCode(result.pole)}
              </strong>
            </span>
            <span>
              MT :{" "}
              <strong className="text-textMain">
                {driverCode(result.fastestLap)}
              </strong>
            </span>
            <span>
              DNF :{" "}
              <strong className="text-rose-300">
                {result.dnf.map((id) => driverCode(id)).join(", ") || "—"}
              </strong>
            </span>
          </div>
        </div>
      )}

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
