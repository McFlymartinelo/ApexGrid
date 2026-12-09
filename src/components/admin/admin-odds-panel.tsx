"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Lock, Sparkles } from "lucide-react";

import {
  generateOddsAction,
  publishOddsAction,
  saveOddsAction,
} from "@/app/(app)/admin/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import type { AdminOddsRow } from "@/lib/admin-types";

type Values = {
  podiumOdd: string;
  poleOdd: string;
  fastestLapOdd: string;
  dnfOdd: string;
};

type Busy = "generate" | "save" | "publish" | null;

function initialValues(rows: AdminOddsRow[]): Record<string, Values> {
  const map: Record<string, Values> = {};
  for (const row of rows) {
    map[row.driver.externalId] = {
      podiumOdd: row.odds?.podiumOdd ?? "",
      poleOdd: row.odds?.poleOdd ?? "",
      fastestLapOdd: row.odds?.fastestLapOdd ?? "",
      dnfOdd: row.odds?.dnfOdd ?? "",
    };
  }
  return map;
}

export function AdminOddsPanel({
  sessionId,
  published,
  rows,
}: {
  sessionId: string;
  published: boolean;
  rows: AdminOddsRow[];
}) {
  const router = useRouter();
  const [values, setValues] = useState<Record<string, Values>>(() =>
    initialValues(rows),
  );
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    setValues(initialValues(rows));
  }, [rows]);

  const allFilled = rows.every((row) => {
    const value = values[row.driver.externalId];
    return (
      value &&
      value.podiumOdd.trim() !== "" &&
      value.poleOdd.trim() !== "" &&
      value.fastestLapOdd.trim() !== "" &&
      value.dnfOdd.trim() !== ""
    );
  });

  function update(
    driverExternalId: string,
    field: keyof Values,
    value: string,
  ) {
    setValues((current) => ({
      ...current,
      [driverExternalId]: {
        ...(current[driverExternalId] ?? {
          podiumOdd: "",
          poleOdd: "",
          fastestLapOdd: "",
          dnfOdd: "",
        }),
        [field]: value,
      },
    }));
  }

  async function handleGenerate() {
    setError(null);
    setBusy("generate");
    const result = await generateOddsAction(sessionId);
    setBusy(null);
    if (!result.ok) {
      setError(result.message ?? result.error);
      return;
    }
    setToast({ id: Date.now(), tone: "success", text: result.message });
    router.refresh();
  }

  async function handleSave() {
    setError(null);
    setBusy("save");
    const result = await saveOddsAction({
      sessionId,
      odds: rows.map((row) => ({
        driverExternalId: row.driver.externalId,
        ...(values[row.driver.externalId] ?? {
          podiumOdd: "",
          poleOdd: "",
          fastestLapOdd: "",
          dnfOdd: "",
        }),
      })),
    });
    setBusy(null);
    if (!result.ok) {
      setError(result.message ?? result.error);
      return;
    }
    setToast({ id: Date.now(), tone: "success", text: result.message });
    router.refresh();
  }

  async function handlePublish() {
    setError(null);
    setBusy("publish");
    const result = await publishOddsAction(sessionId);
    setBusy(null);
    if (!result.ok) {
      setError(result.message ?? result.error);
      return;
    }
    setToast({ id: Date.now(), tone: "success", text: result.message });
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold text-textMain">
            1. Cotes pilotes
          </h2>
          <p className="mt-0.5 text-[11px] text-textMuted">
            Bornées 1.25 – 15.00 · immuables dès publication.{" "}
            {published ? "Statut : publiées." : "Statut : brouillon."}
          </p>
        </div>
        {published ? (
          <span className="flex items-center gap-1.5 rounded-lg border border-telemetry/30 bg-telemetry/10 px-2.5 py-1 font-mono text-[11px] font-bold text-telemetry">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Immuables
          </span>
        ) : (
          <span className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300">
            BROUILLON
          </span>
        )}
      </div>

      {!published && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleGenerate}
            disabled={busy !== null}
            className="flex min-h-touch items-center gap-2 rounded-xl border border-borderSubtle bg-bgMain px-3.5 text-xs font-bold text-textMain transition hover:bg-surfaceAlt disabled:opacity-50"
          >
            {busy === "generate" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="h-4 w-4 text-telemetry" aria-hidden="true" />
            )}
            Générer par défaut
          </button>
          <button
            type="button"
            onClick={handlePublish}
            disabled={busy !== null || !allFilled}
            className="flex min-h-touch items-center gap-2 rounded-xl border border-telemetry/40 bg-telemetry/15 px-3.5 text-xs font-bold text-telemetry transition hover:bg-telemetry/20 disabled:opacity-50"
          >
            {busy === "publish" ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4" aria-hidden="true" />
            )}
            Publier et verrouiller
          </button>
        </div>
      )}

      <div className="space-y-2 md:hidden">
        {rows.map((row) => {
          const value = values[row.driver.externalId] ?? {
            podiumOdd: "",
            poleOdd: "",
            fastestLapOdd: "",
            dnfOdd: "",
          };
          return (
            <article
              key={row.driver.externalId}
              className="rounded-xl border border-borderSubtle bg-bgMain p-2.5"
            >
              <div className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-4 w-1 shrink-0 rounded-full"
                  style={{ backgroundColor: row.driver.teamColorHex }}
                />
                <span className="font-mono text-xs font-bold text-textMain">
                  {row.driver.code}
                </span>
                <span className="min-w-0 truncate text-[11px] text-textMuted">
                  {row.driver.fullName}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {(
                  [
                    ["podiumOdd", "Podium"],
                    ["poleOdd", "Pole"],
                    ["fastestLapOdd", "MT"],
                    ["dnfOdd", "DNF"],
                  ] as const
                ).map(([field, label]) => (
                  <label
                    key={field}
                    className="flex min-w-0 flex-col gap-1 text-[10px] font-bold text-textMuted"
                  >
                    {label}
                    {published ? (
                      <span className="flex min-h-touch items-center font-mono text-[11px] font-bold text-textMain">
                        {value[field] || "—"}
                      </span>
                    ) : (
                      <input
                        type="number"
                        inputMode="decimal"
                        min={1.25}
                        max={15}
                        step={0.01}
                        value={value[field]}
                        aria-label={`${row.driver.code} ${label}`}
                        onChange={(event) =>
                          update(
                            row.driver.externalId,
                            field,
                            event.target.value,
                          )
                        }
                        className="h-11 w-full min-w-0 rounded-lg border border-borderSubtle bg-surface px-1.5 text-center font-mono text-xs text-textMain focus:border-telemetry focus:outline-none"
                      />
                    )}
                  </label>
                ))}
              </div>
            </article>
          );
        })}
      </div>

      <div className="hidden w-full max-w-full overflow-x-auto rounded-xl border border-borderSubtle md:block">
        <table className="w-full min-w-[620px] text-left text-[11px]">
          <thead className="bg-bgMain font-mono uppercase text-textMuted">
            <tr>
              <th className="px-3 py-2 font-bold">Pilote</th>
              <th className="px-2 py-2 font-bold">Podium</th>
              <th className="px-2 py-2 font-bold">Pole</th>
              <th className="px-2 py-2 font-bold">MT</th>
              <th className="px-2 py-2 font-bold">DNF</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borderSubtle">
            {rows.map((row) => {
              const value = values[row.driver.externalId] ?? {
                podiumOdd: "",
                poleOdd: "",
                fastestLapOdd: "",
                dnfOdd: "",
              };
              return (
                <tr key={row.driver.externalId} className="bg-surface">
                  <td className="px-3 py-1.5">
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-4 w-1 rounded-full"
                        style={{ backgroundColor: row.driver.teamColorHex }}
                      />
                      <span className="font-mono font-bold text-textMain">
                        {row.driver.code}
                      </span>
                      <span className="truncate text-textMuted">
                        {row.driver.fullName}
                      </span>
                    </span>
                  </td>
                  {(
                    [
                      ["podiumOdd", "podium"],
                      ["poleOdd", "pole"],
                      ["fastestLapOdd", "meilleur tour"],
                      ["dnfOdd", "DNF"],
                    ] as const
                  ).map(([field, label]) => (
                    <td key={field} className="px-2 py-1.5">
                      {published ? (
                        <span className="font-mono font-bold text-textMain">
                          {value[field] || "—"}
                        </span>
                      ) : (
                        <input
                          type="number"
                          inputMode="decimal"
                          min={1.25}
                          max={15}
                          step={0.01}
                          value={value[field]}
                          aria-label={`${row.driver.code} ${label}`}
                          onChange={(event) =>
                            update(
                              row.driver.externalId,
                              field,
                              event.target.value,
                            )
                          }
                          className="h-11 w-20 rounded-lg border border-borderSubtle bg-bgMain px-2 font-mono text-xs text-textMain focus:border-telemetry focus:outline-none"
                        />
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {!published && (
        <button
          type="button"
          onClick={handleSave}
          disabled={busy !== null || !allFilled}
          className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-racingRed text-xs font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
        >
          {busy === "save" && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          Enregistrer les cotes
        </button>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200"
        >
          {error}
        </p>
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </section>
  );
}

