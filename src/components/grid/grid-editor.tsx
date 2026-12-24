"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ListOrdered } from "lucide-react";

import { savePrediction } from "@/app/(app)/grid/actions";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import { useMediaQuery } from "@/components/ui/use-media-query";
import type { BetKey } from "@/lib/domain";
import {
  SESSION_RULES,
  isQualifyingSession,
  requiredPositionBets,
} from "@/lib/domain";
import { driverCar } from "@/lib/driver-car";
import { driverLastName } from "@/lib/driver-name";
import {
  EMPTY_PICKS,
  fillEmptySlots,
  hasCompleteGrid,
  isPositionSlot,
  nextEmptySlot,
  selectDriverForBet,
  type DraftPicks,
} from "@/lib/grid-picks";
import { positionResultLabel } from "@/lib/grid-result";
import { parseOddToCents } from "@/lib/odds";
import { computePotentialScore } from "@/lib/scoring";
import { closedGridMessage } from "@/lib/session-messages";
import type {
  SavePredictionError,
  WeekendSessionView,
  WeekendView,
} from "@/lib/weekend-types";

import { BonusTile } from "./bonus-tile";
import { betMetaFor, oddForBet } from "./bet-meta";
import { BreakdownPanel } from "./breakdown-panel";
import { Countdown } from "./countdown";
import { DriverPickerPanel, DriverPickerSheet } from "./driver-picker";
import { JokerPanel } from "./joker-panel";
import { LateSwapPanel } from "./late-swap-panel";
import { PaddockSection } from "./paddock-section";
import { ShareCardModal } from "./share-card-modal";
import { StartingGrid, type GridSlotView } from "./starting-grid";
import { StreakBanner } from "./streak-banner";

const SAVE_ERRORS: Record<SavePredictionError, string> = {
  UNAUTHENTICATED: "Ta session a expiré. Reconnecte-toi pour enregistrer.",
  INVALID_INPUT: "Cette grille n'est pas valide. Vérifie tes choix.",
  SESSION_NOT_FOUND: "Cette séance est introuvable.",
  STATUS_NOT_OPEN: "Trop tard, les pronostics sont fermés pour cette séance.",
  LOCK_TIME_REACHED:
    "Trop tard, les pronostics viennent de fermer. Ta grille n'a pas été enregistrée.",
  ODDS_NOT_PUBLISHED: "Les cotes de cette séance ne sont pas encore publiées.",
  INVALID_BETS: "Un de tes pronostics n'est pas disponible pour cette séance.",
  MISSING_PICKS:
    "Complète toutes les positions avant d'enregistrer (P1 à P10 en course/sprint, P1 à P3 en qualifications).",
  DUPLICATE_PODIUM:
    "Un pilote ne peut occuper qu'une seule place de la grille.",
  UNKNOWN_DRIVER: "Un pilote sélectionné n'est plus disponible cette saison.",
  MISSING_ODDS: "Une cote manque pour un pilote sélectionné.",
  INTERNAL: "Un problème est survenu. Réessaie dans un instant.",
};

export function GridEditor({
  view,
  session,
}: {
  view: WeekendView;
  session: WeekendSessionView;
}) {
  const router = useRouter();
  /** The driver list then sits next to the grid instead of over it. */
  const wide = useMediaQuery("(min-width: 1280px)");
  const initialPicks = session.prediction ?? EMPTY_PICKS;

  const [draft, setPicks] = useState<DraftPicks>(initialPicks);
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
  // Once closed, only the stored grid counts: an unsaved draft is not shown.
  // The pole freezes earlier, when the session that decides it starts.
  const poleLocked =
    now !== null &&
    session.poleLockAtUtc !== null &&
    now >= new Date(session.poleLockAtUtc).getTime();
  const picks = useMemo<DraftPicks>(() => {
    if (!editable) return initialPicks;
    return poleLocked ? { ...draft, pole: initialPicks.pole } : draft;
  }, [editable, poleLocked, draft, initialPicks]);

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
  const dirty =
    JSON.stringify(poleLocked ? { ...draft, pole: savedPicks.pole } : draft) !==
    JSON.stringify(savedPicks);
  const otherBets = session.availableBets.filter(
    (bet) => bet === "pole" || bet === "fastest_lap" || bet === "dnf",
  );
  const slots = requiredPositionBets(session.type);
  const emptySlot = nextEmptySlot(picks, slots);
  const filled = slots.filter((slot) => picks[slot] !== null).length;
  const openBet = poleLocked && pickerBet === "pole" ? null : pickerBet;
  const activeBet = openBet ?? (wide ? emptySlot : null);

  const gridSlots = slots.map((slot, index): GridSlotView => {
    const driverId = picks[slot];
    const driver = driverId ? driversByExternal.get(driverId) : undefined;
    const odd = driver
      ? oddForBet(oddsByDriver.get(driver.externalId), slot)
      : null;
    const line = scoreByBet.get(slot);
    const waiting =
      line?.outcome === "PENDING_RESULT" || line?.outcome === "MISSING_ODDS";
    const points = scored
      ? (line?.points ?? 0)
      : (potential.lines.find((entry) => entry.bet === slot)?.points ?? 0);

    return {
      slot,
      position: index + 1,
      driver: driver
        ? driverCar(driver, view.drivers, view.seasonYear)
        : null,
      value: scored && waiting ? "" : points > 0 ? `+${points}` : "0",
      tone: !scored
        ? "gain"
        : line?.outcome === "EXACT_POSITION"
          ? "exact"
          : waiting
            ? "pending"
            : points > 0
              ? "neutral"
              : "lost",
      detail: scored
        ? positionResultLabel(line, session.officialResult)
        : odd
          ? `cote ${odd}`
          : "sans cote",
    };
  });
  const closed = closedGridMessage({
    status: session.status === "OPEN" ? "LOCKED" : session.status,
    oddsPublished: session.oddsPublished,
    hasPrediction: session.prediction !== null,
    hasResult: session.officialResult !== null,
    unsavedChanges: dirty,
  });
  const exactPlaces = gridSlots.filter((slot) => slot.tone === "exact").length;

  function selectDriver(driverExternalId: string) {
    if (!activeBet) return;
    const next = selectDriverForBet(picks, activeBet, driverExternalId);
    setPicks(next);
    // Moves on to the next empty place; a full grid closes the list.
    setPickerBet(
      isPositionSlot(activeBet) ? nextEmptySlot(next, slots) : null,
    );
  }

  /** Fills the empty places in odds order: the shortest odd is the favourite. */
  function fillWithFavourites() {
    const oddField = isQualifyingSession(session.type)
      ? "poleOdd"
      : "podiumOdd";
    const ranked = view.drivers
      .filter((driver) => driver.isActive)
      .flatMap((driver) => {
        const odd = oddsByDriver.get(driver.externalId)?.[oddField];
        return odd ? [{ driver, cents: parseOddToCents(odd) }] : [];
      })
      .sort(
        (a, b) =>
          a.cents - b.cents ||
          a.driver.fullName.localeCompare(b.driver.fullName, "fr"),
      )
      .map(({ driver }) => driver.externalId);

    setPicks((current) => fillEmptySlots(current, slots, ranked));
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
        text: "Grille enregistrée. Tu peux la modifier jusqu'à la fermeture.",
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
    <div
      className={`space-y-4 ${
        editable || scored
          ? // Keeps toasts above the sticky bar.
            "[--toast-bottom-md:7.5rem] [--toast-bottom:calc(9.5rem+env(safe-area-inset-bottom))]"
          : ""
      }`}
    >
      <Link
        href={`/gp?gp=${view.grandPrix.id}&session=${session.type}`}
        className="flex min-h-touch w-fit items-center gap-1.5 text-xs font-bold text-textMuted transition hover:text-textMain"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Week-end GP
      </Link>

      {!editable && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-[13px] leading-relaxed text-amber-200"
        >
          <strong className="font-bold">{closed.title}</strong> {closed.text}
        </div>
      )}

      <LateSwapPanel
        session={session}
        drivers={view.drivers}
        odds={session.odds}
        jokers={view.jokers}
        now={now}
      />

      <div
        className={
          editable ? "xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-4" : ""
        }
      >
        <div className="space-y-4">
          <StartingGrid
            slots={gridSlots}
            activeSlot={
              activeBet && isPositionSlot(activeBet) ? activeBet : null
            }
            editable={editable}
            onPick={setPickerBet}
          />

          {editable && emptySlot && (
            <button
              type="button"
              onClick={fillWithFavourites}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-telemetry/40 bg-telemetry/10 text-sm font-bold text-telemetry transition hover:bg-telemetry/15"
            >
              <ListOrdered className="h-[18px] w-[18px]" aria-hidden="true" />
              Compléter avec les favoris
            </button>
          )}

          {otherBets.length > 0 && (
            <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <h2 className="font-mono text-[13px] font-bold uppercase tracking-[0.08em] text-textMain">
                  Bonus
                </h2>
                <span className="text-xs text-textMuted">
                  {SESSION_RULES[session.type].poleReference}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {otherBets.map((bet) => {
                  const driverId = picks[bet];
                  const driver = driverId
                    ? driversByExternal.get(driverId)
                    : undefined;
                  const line = scoreByBet.get(bet);
                  return (
                    <BonusTile
                      key={bet}
                      label={betMetaFor(bet, session.type).label}
                      driverName={
                        driver ? driverLastName(driver.fullName) : null
                      }
                      points={
                        scored
                          ? (line?.points ?? 0)
                          : (potential.lines.find((entry) => entry.bet === bet)
                              ?.points ?? 0)
                      }
                      outcome={line?.outcome}
                      active={activeBet === bet}
                      disabled={!editable || (bet === "pole" && poleLocked)}
                      onClick={() => setPickerBet(bet)}
                    />
                  );
                })}
              </div>
              {editable && session.poleLockAtUtc && (
                <p className="text-xs text-textMuted">
                  {poleLocked ? (
                    "La pole est fermée, le reste de ta grille est encore modifiable."
                  ) : (
                    <>
                      La pole ferme dans{" "}
                      <Countdown targetIso={session.poleLockAtUtc} />, avant le
                      reste de ta grille.
                    </>
                  )}
                </p>
              )}
            </section>
          )}
        </div>

        {editable && wide && (
          <DriverPickerPanel
            bet={activeBet}
            sessionType={session.type}
            slots={slots}
            drivers={view.drivers}
            odds={session.odds}
            picks={picks}
            onSelect={selectDriver}
            onChangeSlot={setPickerBet}
          />
        )}
      </div>

      <JokerPanel sessionId={session.id} jokers={view.jokers} />

      <StreakBanner streak={view.streak} />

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

      <ShareCardModal
        sessionId={session.id}
        hasPrediction={session.prediction !== null}
        beforeReveal={
          now !== null && now < new Date(session.revealAtUtc).getTime()
        }
      />

      {(editable || scored) && (
        <div className="sticky bottom-[calc(53px+env(safe-area-inset-bottom))] z-20 -mx-4 space-y-2.5 border-t border-borderSubtle bg-surface px-4 py-2.5 md:bottom-4 md:mx-0 md:rounded-2xl md:border md:p-4 md:shadow-2xl">
          {!scored && (
            <div
              role="img"
              aria-label={`${filled} places remplies sur ${slots.length}`}
              className="flex gap-[3px]"
            >
              {slots.map((slot) => (
                <span
                  key={slot}
                  className={`h-1 flex-1 rounded-sm ${
                    slot === activeBet
                      ? "bg-racingRedLight"
                      : picks[slot]
                        ? "bg-telemetry"
                        : "bg-borderSubtle"
                  }`}
                />
              ))}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-lg font-extrabold leading-tight text-telemetry">
                {scored && session.score
                  ? `+${session.score.total} pts`
                  : `max +${potential.total}`}
              </p>
              <p className="mt-0.5 text-[13px] text-textMuted">
                {scored ? (
                  <>
                    {exactPlaces} place{exactPlaces > 1 ? "s" : ""} exacte
                    {exactPlaces > 1 ? "s" : ""}
                    {session.score?.jokers?.drsDouble && ", DRS ×2 inclus"}
                  </>
                ) : (
                  <>
                    {filled}/{slots.length}, ferme dans{" "}
                    <Countdown targetIso={session.lockAtUtc} />
                  </>
                )}
              </p>
            </div>
            {!scored && (
              <button
                type="button"
                onClick={
                  gridComplete || wide
                    ? handleSave
                    : () => setPickerBet(emptySlot)
                }
                disabled={saving || (gridComplete ? !dirty : wide)}
                className="min-h-[48px] shrink-0 rounded-xl border border-racingRed bg-racingRed px-5 text-[15px] font-extrabold text-white transition hover:bg-[#c00500] disabled:border-borderSubtle disabled:bg-surfaceAlt disabled:text-textMuted"
              >
                {saving
                  ? "Enregistrement…"
                  : gridComplete
                    ? dirty
                      ? "Enregistrer"
                      : "Enregistrée"
                    : wide
                      ? "Enregistrer"
                      : "Continuer"}
              </button>
            )}
          </div>
        </div>
      )}

      {editable && !wide && openBet && (
        <DriverPickerSheet
          bet={openBet}
          sessionType={session.type}
          slots={slots}
          drivers={view.drivers}
          odds={session.odds}
          picks={picks}
          onSelect={selectDriver}
          onChangeSlot={setPickerBet}
          onClose={() => setPickerBet(null)}
        />
      )}

      <Toast message={toast} onClose={() => setToast(null)} />
    </div>
  );
}
