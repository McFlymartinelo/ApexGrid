"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, Loader2, Lock } from "lucide-react";

import { applyLateSwapAction } from "@/app/(app)/grid/actions";
import { Countdown } from "@/components/grid/countdown";
import { LocalTime } from "@/components/grid/local-time";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import {
  LATE_SWAP_ERROR_MESSAGES,
  LATE_SWAP_SLOTS,
  lateSwapCloseAt,
  type LateSwapActionResult,
  type LateSwapSlot,
} from "@/lib/late-swap";
import type {
  WeekendDriver,
  WeekendJokerView,
  WeekendOdds,
  WeekendSessionView,
} from "@/lib/weekend-types";

function errorMessage(result: LateSwapActionResult): string {
  if (result.ok) return "";
  if (result.error === "RATE_LIMITED") {
    return `Trop de tentatives. Réessaie dans ${result.retryAfterSeconds ?? 60} s.`;
  }
  if (result.error === "UNAUTHENTICATED") {
    return "Ta session a expiré. Reconnecte-toi.";
  }
  if (result.error === "INVALID_INPUT") return "Requête invalide.";
  if (result.error === "SESSION_NOT_FOUND") {
    return "Cette séance est introuvable.";
  }
  if (result.error === "INTERNAL") {
    return "Un problème est survenu. Réessaie dans un instant.";
  }
  return LATE_SWAP_ERROR_MESSAGES[result.error];
}

export function LateSwapPanel({
  session,
  drivers,
  odds,
  jokers,
  now,
}: {
  session: WeekendSessionView;
  drivers: WeekendDriver[];
  odds: WeekendOdds[];
  jokers: WeekendJokerView[];
  now: number | null;
}) {
  const router = useRouter();
  const [slot, setSlot] = useState<LateSwapSlot>("p3");
  const [newDriver, setNewDriver] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const undercut = jokers.find(
    (joker) => joker.type === "UNDERCUT_LATE_SWAP",
  );
  const otherJokerActive = jokers.some(
    (joker) =>
      joker.type !== "UNDERCUT_LATE_SWAP" &&
      joker.usedOnSessionId === session.id,
  );

  const driverByExternal = useMemo(
    () => new Map(drivers.map((driver) => [driver.externalId, driver])),
    [drivers],
  );
  const oddByExternal = useMemo(
    () => new Map(odds.map((entry) => [entry.driverExternalId, entry])),
    [odds],
  );

  const podium = session.prediction
    ? [session.prediction.p1, session.prediction.p2, session.prediction.p3]
    : [null, null, null];
  const podiumSet = new Set(podium.filter((value): value is string => !!value));

  const eligibleDrivers = useMemo(
    () =>
      drivers
        .filter((driver) => driver.isActive && !podiumSet.has(driver.externalId))
        .filter((driver) => oddByExternal.has(driver.externalId))
        .sort((a, b) => {
          const oddA = Number(oddByExternal.get(a.externalId)?.podiumOdd ?? 0);
          const oddB = Number(oddByExternal.get(b.externalId)?.podiumOdd ?? 0);
          return oddA - oddB || a.code.localeCompare(b.code);
        }),
    [drivers, oddByExternal, podiumSet],
  );

  if (session.type !== "RACE" || session.prediction === null) return null;
  if (
    undercut?.usedOnSessionId !== null &&
    undercut?.usedOnSessionId !== undefined &&
    undercut.usedOnSessionId !== session.id
  ) {
    return null;
  }
  if (now === null) return null;

  const openAt = new Date(session.lockAtUtc).getTime();
  const closeAt = lateSwapCloseAt(new Date(session.startsAtUtc));
  const closeAtIso = closeAt.toISOString();

  if (undercut?.usedOnSessionId === session.id) {
    return (
      <section className="flex items-start gap-2.5 rounded-2xl border border-violet-500/30 bg-violet-500/10 p-3.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-300">
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <p className="text-xs font-extrabold text-violet-100">
            Échange tardif effectué
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-violet-200/85">
            {undercut.lateSwapDetail ?? "Pilote remplacé"} · irréversible ·
            révélé aux autres à{" "}
            <LocalTime
              iso={undercut.lateSwapCloseAtUtc ?? session.revealAtUtc}
              className="font-mono"
            />
          </p>
        </div>
      </section>
    );
  }

  const windowOpen =
    now >= openAt &&
    now <= closeAt.getTime() &&
    session.status === "LOCKED";

  if (!windowOpen) return null;

  const oldExternal = session.prediction[slot];
  const oldDriver = oldExternal
    ? driverByExternal.get(oldExternal)
    : undefined;
  const newDriverRow = newDriver
    ? driverByExternal.get(newDriver)
    : undefined;
  const canSubmit =
    !!newDriver &&
    newDriver !== oldExternal &&
    !podiumSet.has(newDriver) &&
    !busy &&
    !otherJokerActive;

  async function submit() {
    if (!canSubmit) return;
    setBusy(true);
    setToast(null);

    const result = await applyLateSwapAction({
      sessionId: session.id,
      slot,
      newDriverExternalId: newDriver,
    });

    setBusy(false);

    if (!result.ok) {
      setToast({ id: Date.now(), tone: "error", text: errorMessage(result) });
      return;
    }

    setToast({
      id: Date.now(),
      tone: "success",
      text: `Échange confirmé : ${result.detail.slot.toUpperCase()} ${result.detail.oldCode} → ${result.detail.newCode}.`,
    });
    setNewDriver("");
    router.refresh();
  }

  return (
    <section className="space-y-3 rounded-2xl border border-violet-500/30 bg-violet-500/[0.07] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-violet-200">
            <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
            Échange tardif
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-violet-100/80">
            Un seul pilote du podium. Irréversible dès l&apos;activation.
          </p>
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2 py-1 font-mono text-[11px] font-bold text-violet-200">
          <Lock className="h-3 w-3" aria-hidden="true" />
          <Countdown targetIso={closeAtIso} />
        </span>
      </div>

      <div className="rounded-xl border border-violet-500/20 bg-bgMain px-2.5 py-2 font-mono text-[11px] text-textMuted">
        Révélation aux autres membres à{" "}
        <LocalTime iso={session.revealAtUtc} className="text-textMain" /> · le
        nouveau pilote est noté avec sa cote podium.
      </div>

      {otherJokerActive && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-200">
          Un autre joker est déjà actif sur cette séance. Un seul joker par
          séance : l&apos;échange tardif est indisponible.
        </div>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        {LATE_SWAP_SLOTS.map((value) => {
          const external = session.prediction
            ? session.prediction[value]
            : null;
          const driver = external ? driverByExternal.get(external) : undefined;
          const active = slot === value;

          return (
            <button
              key={value}
              type="button"
              onClick={() => setSlot(value)}
              disabled={otherJokerActive}
              className={`min-h-touch rounded-xl border px-2 py-1.5 text-left transition ${
                active
                  ? "border-violet-400/60 bg-violet-500/15"
                  : "border-borderSubtle bg-bgMain"
              }`}
            >
              <span className="block font-mono text-[11px] font-bold text-violet-200">
                {value.toUpperCase()}
              </span>
              <span className="mt-0.5 flex items-center gap-1.5">
                {driver && (
                  <span
                    className="h-3 w-1 rounded-full"
                    style={{ backgroundColor: driver.teamColorHex }}
                    aria-hidden="true"
                  />
                )}
                <span className="text-[11px] font-extrabold text-textMain">
                  {driver?.code ?? "—"}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <label className="block">
        <span className="text-[11px] font-bold text-textMuted">
          Nouveau pilote
        </span>
        <select
          value={newDriver}
          onChange={(event) => setNewDriver(event.target.value)}
          disabled={otherJokerActive || busy}
          className="mt-1 min-h-touch w-full rounded-xl border border-borderSubtle bg-bgMain px-2 text-xs text-textMain focus:border-violet-400 focus:outline-none disabled:opacity-50"
        >
          <option value="">— Choisir un pilote hors podium —</option>
          {eligibleDrivers.map((driver) => {
            const odd = oddByExternal.get(driver.externalId)?.podiumOdd;
            return (
              <option key={driver.externalId} value={driver.externalId}>
                {driver.code} — {driver.fullName} ({odd})
              </option>
            );
          })}
        </select>
      </label>

      <button
        type="button"
        onClick={submit}
        disabled={!canSubmit}
        className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-violet-500 text-xs font-extrabold text-violet-950 transition hover:bg-violet-400 disabled:opacity-50"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
        )}
        Confirmer {slot.toUpperCase()}
        {oldDriver ? ` ${oldDriver.code}` : ""}
        {newDriverRow ? ` → ${newDriverRow.code}` : ""}
      </button>

      <p className="text-[11px] leading-relaxed text-violet-100/70">
        Fenêtre ouverte du verrouillage à{" "}
        <LocalTime iso={closeAtIso} className="font-mono text-violet-200" />.
        Le chemin normal d&apos;enregistrement reste refusé après le
        verrouillage.
      </p>

      <Toast message={toast} onClose={() => setToast(null)} />
    </section>
  );
}
