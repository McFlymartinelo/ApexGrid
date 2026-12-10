"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Lock, Save, TimerReset } from "lucide-react";

import { savePrediction } from "@/app/(app)/grid/actions";
import type { BetKey } from "@/lib/domain";
import { SESSION_RULES } from "@/lib/domain";
import {
  EMPTY_PICKS,
  PODIUM_SLOTS,
  POINTS_SLOTS,
  hasCompleteGrid,
  selectDriverForBet,
  type DraftPicks,
} from "@/lib/grid-picks";
import { parseOddToCents } from "@/lib/odds";
import { computePotentialScore } from "@/lib/scoring";
import type {
  SavePredictionError,
  WeekendSessionView,
  WeekendView,
} from "@/lib/weekend-types";

import { BetCard } from "./bet-card";
import { betMetaFor, oddForBet } from "./bet-meta";
import { BreakdownPanel } from "./breakdown-panel";
import { Countdown } from "./countdown";
import { DriverPicker } from "./driver-picker";
import { JokerPanel } from "./joker-panel";
import { LateSwapPanel } from "./late-swap-panel";
import { PaddockSection } from "./paddock-section";
import { ShareCardModal } from "./share-card-modal";
import { StreakBanner } from "./streak-banner";
import { Toast, type ToastMessage } from "@/components/ui/toast";

const SAVE_ERRORS: Record<SavePredictionError, string> = {
  UNAUTHENTICATED: "Ta session a expiré. Reconnecte-toi pour enregistrer.",
  INVALID_INPUT: "La grille envoyée est invalide.",
  SESSION_NOT_FOUND: "Cette séance est introuvable.",
  STATUS_NOT_OPEN: "La séance n'est plus ouverte aux pronostics.",
  LOCK_TIME_REACHED:
    "Le verrouillage est atteint : la grille n'a pas été enregistrée.",
  ODDS_NOT_PUBLISHED: "Les cotes de cette séance ne sont pas encore publiées.",
  INVALID_BETS: "Un pari envoyé n'est pas disponible pour cette séance.",
  MISSING_PICKS:
    "Complète toutes les positions avant d'enregistrer (P1 à P10 en course/sprint, P1 à P3 en qualifications).",
  DUPLICATE_PODIUM:
    "Un pilote ne peut occuper qu'une seule place de la grille.",
  UNKNOWN_DRIVER: "Un pilote sélectionné n'est plus disponible cette saison.",
  MISSING_ODDS: "Une cote manque pour un pilote sélectionné.",
  INTERNAL: "Erreur serveur. Réessaie dans un instant.",
};

export function GridEditor({
  view,
  session,
}: {
  view: WeekendView;
  session: WeekendSessionView;
}) {
  const router = useRouter();
  const initialPicks = session.prediction ?? EMPTY_PICKS;

  const [picks, setPicks] = useState<DraftPicks>(initialPicks);
  const [savedPicks, setSavedPicks] = useState<DraftPicks>(initialPicks);
  const [pickerBet, setPickerBet] = useState<BetKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const lockReached =
    now !== null && now >= new Date(session.lockAtUtc).getTime();
  const editable = session.canEdit && !lockReached;
  const scored = session.score !== null;

  const oddsByDriver = useMemo(
    () =>
      new Map(
        session.odds.map((entry) => [entry.driverExternalId, entry]),
      ),
    [session.odds],
  );
  const driversByExternal = useMemo(
    () => new Map(view.drivers.map((driver) => [driver.externalId, driver])),
    [view.drivers],
  );
  const potential = useMemo(
    () =>
      computePotentialScore({
        sessionType: session.type,
        picks,
        odds: session.odds,
      }),
    [session.type, session.odds, picks],
  );
  const scoreByBet = useMemo(
    () =>
      new Map(
        (session.score?.lines ?? []).map((line) => [line.bet, line]),
      ),
    [session.score],
  );

  const gridComplete = hasCompleteGrid(session.type, picks);
  const dirty = JSON.stringify(picks) !== JSON.stringify(savedPicks);
  const otherBets = session.availableBets.filter(
    (bet) => bet === "pole" || bet === "fastest_lap" || bet === "dnf",
  );
  const pointsZoneAvailable = session.availableBets.includes("p4");

  function selectDriver(driverExternalId: string) {
    if (!pickerBet) return;
    setPicks((current) =>
      selectDriverForBet(current, pickerBet, driverExternalId),
    );
    setPickerBet(null);
  }

  /**
   * Fills P1–P10 (or P1–P3 in qualifying) using the odds order: the shortest
   * odd is the favourite and goes to P1. Existing fact bets are preserved.
   */
  function prefillFromOdds() {
    const slots = pointsZoneAvailable
      ? ([...PODIUM_SLOTS, ...POINTS_SLOTS] as const)
      : PODIUM_SLOTS;
    const oddField = pointsZoneAvailable ? "podiumOdd" : "poleOdd";

    const ranked = view.drivers
      .filter((driver) => driver.isActive)
      .map((driver) => ({
        driver,
        odd: oddsByDriver.get(driver.externalId)?.[oddField] ?? null,
      }))
      .filter(
        (entry): entry is { driver: (typeof view.drivers)[number]; odd: string } =>
          entry.odd !== null,
      )
      .sort((a, b) => {
        try {
          return parseOddToCents(a.odd) - parseOddToCents(b.odd);
        } catch {
          return a.driver.fullName.localeCompare(b.driver.fullName, "fr");
        }
      });

    setPicks((current) => {
      const next: DraftPicks = { ...current };
      slots.forEach((slot, index) => {
        next[slot] = ranked[index]?.driver.externalId ?? null;
      });
      return next;
    });
    setPickerBet(null);
  }

  async function handleSave() {
    if (saving) return;
    setSaving(true);
    setToast(null);

    const result = await savePrediction({ sessionId: session.id, picks });
    setSaving(false);

    if (result.ok) {
      setSavedPicks(picks);
      setToast({
        id: Date.now(),
        tone: "success",
        text: "Grille enregistrée. Le gain max est recalculé côté serveur.",
      });
      router.refresh();
      return;
    }

    setToast({
      id: Date.now(),
      tone: "error",
      text: SAVE_ERRORS[result.error],
    });
    if (
      result.error === "LOCK_TIME_REACHED" ||
      result.error === "STATUS_NOT_OPEN"
    ) {
      router.refresh();
    }
  }

  return (
    <div className="space-y-4">
      <Link
        href={`/gp?gp=${view.grandPrix.id}&session=${session.type}`}
        className="flex min-h-touch w-fit items-center gap-1.5 text-[11px] font-bold text-textMuted transition hover:text-textMain"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Week-end GP
      </Link>

      <div className="flex items-center justify-between gap-2 rounded-xl border border-borderSubtle bg-surface px-3.5 py-2.5 text-[11px]">
        <span className="flex items-center gap-2 text-textMuted">
          <Lock className="h-3.5 w-3.5 text-textMuted" aria-hidden="true" />
          Cotes séance{" "}
          {session.oddsPublished ? "(immuables)" : "(en préparation)"}
        </span>
        <span className="font-mono font-bold text-textMain">
          1.25 – 15.00
        </span>
      </div>

      {!editable && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[11px] leading-relaxed text-amber-200">
          <strong className="font-bold">Lecture seule.</strong>{" "}
          {!session.oddsPublished
            ? "Les cotes ne sont pas encore publiées."
            : session.status !== "OPEN"
              ? `Statut ${session.status} : toute écriture est refusée par le serveur (409).`
              : "Le verrouillage vient d'être atteint. Recharge la page pour actualiser."}
        </div>
      )}

      <StreakBanner streak={view.streak} />

      <JokerPanel sessionId={session.id} jokers={view.jokers} />

      <LateSwapPanel
        session={session}
        drivers={view.drivers}
        odds={session.odds}
        jokers={view.jokers}
        now={now}
      />

      <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
            Podium
          </h2>
          <span className="font-mono text-[11px] text-textMuted">
            Sans doublon · exact 125 % · désordre 60 %
          </span>
        </div>
        {PODIUM_SLOTS.map((bet) => {
          const driverId = picks[bet];
          const driver = driverId
            ? driversByExternal.get(driverId)
            : undefined;
          const odd = driver
            ? oddForBet(oddsByDriver.get(driver.externalId), bet)
            : null;
          const line = scoreByBet.get(bet);
          const potentialLine = potential.lines.find(
            (entry) => entry.bet === bet,
          );

          return (
            <BetCard
              key={bet}
              bet={bet}
              meta={betMetaFor(bet, session.type)}
              driver={driver}
              odd={odd}
              points={scored ? (line?.points ?? 0) : (potentialLine?.points ?? 0)}
              outcome={line?.outcome}
              scored={scored}
              disabled={!editable}
              onClick={() => setPickerBet(bet)}
            />
          );
        })}
      </section>

      {pointsZoneAvailable && (
        <section className="space-y-2.5 rounded-2xl border border-telemetry/20 bg-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-telemetry">
              Zone des points · P4 → P10
            </h2>
            <span className="font-mono text-[11px] text-textMuted">
              Base 15 · exact 125 % · top 10 ±6 = 50 %
            </span>
          </div>
          <div className="h-px w-full bg-gradient-to-r from-telemetry/40 via-borderSubtle to-transparent" />
          {POINTS_SLOTS.map((bet) => {
            const driverId = picks[bet];
            const driver = driverId
              ? driversByExternal.get(driverId)
              : undefined;
            const odd = driver
              ? oddForBet(oddsByDriver.get(driver.externalId), bet)
              : null;
            const line = scoreByBet.get(bet);
            const potentialLine = potential.lines.find(
              (entry) => entry.bet === bet,
            );

            return (
              <BetCard
                key={bet}
                bet={bet}
                meta={betMetaFor(bet, session.type)}
                driver={driver}
                odd={odd}
                points={
                  scored ? (line?.points ?? 0) : (potentialLine?.points ?? 0)
                }
                outcome={line?.outcome}
                scored={scored}
                disabled={!editable}
                onClick={() => setPickerBet(bet)}
              />
            );
          })}
        </section>
      )}

      {otherBets.length > 0 && (
        <section className="space-y-2.5 rounded-2xl border border-borderSubtle bg-surface p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
              Faits de séance
            </h2>
            <span className="font-mono text-[11px] text-textMuted">
              {SESSION_RULES[session.type].poleReference}
            </span>
          </div>
          {otherBets.map((bet) => {
            const driverId = picks[bet];
            const driver = driverId
              ? driversByExternal.get(driverId)
              : undefined;
            const odd = driver
              ? oddForBet(oddsByDriver.get(driver.externalId), bet)
              : null;
            const line = scoreByBet.get(bet);
            const potentialLine = potential.lines.find(
              (entry) => entry.bet === bet,
            );

            return (
              <BetCard
                key={bet}
                bet={bet}
                meta={betMetaFor(bet, session.type)}
                driver={driver}
                odd={odd}
                points={
                  scored ? (line?.points ?? 0) : (potentialLine?.points ?? 0)
                }
                outcome={line?.outcome}
                scored={scored}
                disabled={!editable}
                onClick={() => setPickerBet(bet)}
              />
            );
          })}
        </section>
      )}

      {session.type === "RACE" && session.paddock && (
        <PaddockSection
          sessionId={session.id}
          paddock={session.paddock}
          drivers={view.drivers}
          editable={editable}
        />
      )}

      <BreakdownPanel
        sessionType={session.type}
        potential={potential}
        score={session.score}
        drivers={view.drivers}
      />

      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-xs font-extrabold text-textMain">
              {scored ? "Score réel" : "Gain maximum"}
            </span>
            <p className="mt-0.5 text-[11px] text-textMuted">
              {scored
                ? "Résultat officiel appliqué à ta grille."
                : "Cotes × bases, calcul en centièmes entiers."}
            </p>
          </div>
          <span className="shrink-0 whitespace-nowrap font-mono text-lg font-black text-telemetry">
            {scored && session.score
              ? `+${session.score.total} pts`
              : `Max +${potential.total} pts`}
          </span>
        </div>

        {editable ? (
          <>
            <div className="flex items-center gap-2 rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px] text-textMuted">
              <TimerReset className="h-4 w-4 shrink-0 text-telemetry" aria-hidden="true" />
              <span>Verrouillage dans</span>
              <Countdown
                targetIso={session.lockAtUtc}
                className="font-mono font-bold text-textMain"
              />
            </div>

            <button
              type="button"
              onClick={handleSave}
              disabled={!gridComplete || !dirty || saving}
              className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl bg-racingRed text-sm font-extrabold text-white transition hover:bg-[#c00500] disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              {saving ? "Enregistrement…" : "Enregistrer ma grille"}
            </button>

            {!gridComplete && (
              <p className="text-[11px] text-amber-300">
                Complète toutes les positions ({pointsZoneAvailable ? "P1 à P10" : "P1 à P3"}) pour
                enregistrer.
              </p>
            )}
            {gridComplete && !dirty && (
              <p className="text-[11px] text-textMuted">
                Grille déjà enregistrée.
              </p>
            )}
          </>
        ) : (
          <p className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2.5 text-[11px] leading-relaxed text-textMuted">
            {scored
              ? "Cette séance est scorée. Le détail figure ci-dessus."
              : "Cette séance est verrouillée. Tu peux consulter ta grille, mais plus la modifier."}
          </p>
        )}
      </section>

      <ShareCardModal
        sessionId={session.id}
        hasPrediction={session.prediction !== null}
        beforeReveal={
          now !== null && now < new Date(session.revealAtUtc).getTime()
        }
      />

      <DriverPicker
        open={pickerBet !== null}
        bet={pickerBet ?? "p1"}
        sessionType={session.type}
        drivers={view.drivers}
        odds={session.odds}
        picks={picks}
        onSelect={selectDriver}
        onPrefill={prefillFromOdds}
        prefilledSlots={pointsZoneAvailable ? 10 : 3}
        onClose={() => setPickerBet(null)}
      />

      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
