import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import {
  ArrowRight,
  CalendarDays,
  ChevronDown,
  Clock3,
  Flag,
  Gauge,
  MapPin,
  Timer,
  TrendingUp,
} from "lucide-react";

import { CircuitMap } from "@/components/calendar/circuit-map";
import { DevSessionStatus } from "@/components/dev/dev-session-status";
import { BreakdownPanel } from "@/components/grid/breakdown-panel";
import { betMetaFor, oddForBet } from "@/components/grid/bet-meta";
import { Countdown } from "@/components/grid/countdown";
import { LocalTime } from "@/components/grid/local-time";
import { PracticeSessionPanel } from "@/components/grid/practice-session-panel";
import { SessionResultReveal } from "@/components/grid/session-result-reveal";
import { StatusBadge } from "@/components/grid/status-badge";
import { WeekendSessionRail } from "@/components/grid/weekend-session-rail";
import { CircuitBriefing } from "@/components/race-intelligence/circuit-briefing";
import { SessionAnalysis } from "@/components/race-intelligence/session-analysis";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { CountryFlag } from "@/components/ui/country-flag";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { circuitMediaFor } from "@/lib/circuit-media";
import { countryIso } from "@/lib/country-flags";
import {
  EXTRA_SESSION_TYPES,
  SESSION_RULES,
  type ExtraSessionType,
  type SessionStatus,
} from "@/lib/domain";
import { devToolsEnabled } from "@/lib/flags";
import { PODIUM_SLOTS, POINTS_SLOTS } from "@/lib/grid-picks";
import { signedDelta } from "@/lib/results/adjustments";
import type { ScoreOutcome } from "@/lib/scoring";
import { getWeekendView } from "@/lib/weekend";

export const metadata: Metadata = { title: "Week-end GP" };
export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{
    session?: string | string[];
    gp?: string | string[];
    practice?: string | string[];
  }>;
};

function HeroStat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2">
      <span className="block font-mono text-[9px] uppercase tracking-[0.1em] text-textMuted">
        {label}
      </span>
      <span className="mt-0.5 flex items-center gap-1 font-mono text-[11px] font-bold text-textMain">
        {children}
      </span>
    </div>
  );
}

const STATUS_HEADLINE: Partial<Record<SessionStatus, string>> = {
  LOCKED: "SÉANCE VERROUILLÉE",
  LIVE: "SÉANCE EN DIRECT",
  PROVISIONAL: "RÉSULTATS PROVISOIRES",
  FINAL: "RÉSULTATS FINAUX",
};

const OUTCOME_LABEL: Record<ScoreOutcome, string> = {
  EXACT_POSITION: "exact",
  OTHER_PODIUM_POSITION: "podium",
  TOP10_CONSOLATION: "top 10",
  OTHER_TOP10_POSITION: "top 10",
  WIN: "validé",
  MISS: "manqué",
  LOSS: "manqué",
  VOID: "annulé",
  NOT_PREDICTED: "non saisi",
  PENDING_RESULT: "en attente",
  MISSING_ODDS: "cote manquante",
};

const OUTCOME_CLASS: Record<ScoreOutcome, string> = {
  EXACT_POSITION:
    "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  OTHER_PODIUM_POSITION: "border-sky-500/30 bg-sky-500/10 text-sky-300",
  TOP10_CONSOLATION: "border-teal-500/30 bg-teal-500/10 text-teal-300",
  OTHER_TOP10_POSITION: "border-teal-500/30 bg-teal-500/10 text-teal-300",
  WIN: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  MISS: "border-borderSubtle bg-surface text-textMuted",
  LOSS: "border-borderSubtle bg-surface text-textMuted",
  VOID: "border-borderSubtle bg-surface text-textMuted",
  NOT_PREDICTED: "border-borderSubtle bg-surface text-textMuted",
  PENDING_RESULT: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  MISSING_ODDS: "border-amber-500/30 bg-amber-500/10 text-amber-300",
};

export default async function GrandPrixPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const requested = Array.isArray(params.session)
    ? params.session[0]
    : params.session;
  const requestedGp = Array.isArray(params.gp) ? params.gp[0] : params.gp;
  const requestedPractice = Array.isArray(params.practice)
    ? params.practice[0]
    : params.practice;

  const view = await getWeekendView(
    user.id,
    requested,
    new Date(),
    requestedGp,
  );

  if (!view) {
    return (
      <>
        <PageHeader
          eyebrow="Vue 01 · Course"
          title="Week-end GP"
          description="Aucune manche active pour le moment."
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-borderSubtle bg-bgMain text-textMuted">
            <Flag className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-3 text-sm font-extrabold text-textMain">
            Pas encore de week-end à afficher
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Le calendrier sera rempli par la synchronisation Jolpica. En
            développement, lance <code className="font-mono">npm run db:seed</code>.
          </p>
        </section>
      </>
    );
  }

  const session =
    view.sessions.find((item) => item.type === view.selectedSessionType) ??
    view.sessions[0]!;
  const raceSession =
    view.sessions.find((item) => item.type === "RACE") ?? session;

  const selectedPractice =
    requestedPractice &&
    (EXTRA_SESSION_TYPES as readonly string[]).includes(requestedPractice)
      ? (requestedPractice as ExtraSessionType)
      : null;
  const practiceSession = selectedPractice
    ? (view.extraSessions.find((item) => item.type === selectedPractice) ??
      null)
    : null;

  const gpQuery = `gp=${view.grandPrix.id}`;

  const prediction = session.prediction;
  const hasPrediction = prediction !== null;
  const scored = session.score !== null;
  const total = scored ? (session.score?.total ?? 0) : session.potential.total;

  const driversByExternal = new Map(
    view.drivers.map((driver) => [driver.externalId, driver]),
  );
  const oddsByDriver = new Map(
    session.odds.map((entry) => [entry.driverExternalId, entry]),
  );

  const topPicks = PODIUM_SLOTS.map((bet) => {
    const driverId = prediction?.[bet];
    const driver = driverId ? driversByExternal.get(driverId) : undefined;
    return {
      bet,
      meta: betMetaFor(bet, session.type),
      driver,
      odd: driver ? oddForBet(oddsByDriver.get(driver.externalId), bet) : null,
      line: session.score?.lines.find((line) => line.bet === bet) ?? null,
    };
  });

  const scoreLineByBet = new Map(
    (session.score?.lines ?? []).map((line) => [line.bet, line]),
  );
  const officialResult = session.officialResult;
  const paidHits = (session.score?.lines ?? []).filter(
    (line) => line.points > 0,
  ).length;
  const exactHits = (session.score?.lines ?? []).filter(
    (line) => line.outcome === "EXACT_POSITION" || line.outcome === "WIN",
  ).length;

  const remainingPicks =
    session.type === "QUALIFYING"
      ? []
      : POINTS_SLOTS.flatMap((bet) => {
          const driverId = prediction?.[bet];
          const driver = driverId ? driversByExternal.get(driverId) : undefined;
          return driver ? [{ bet, driver }] : [];
        });

  const otherBets = session.availableBets.filter(
    (bet) => bet === "pole" || bet === "fastest_lap" || bet === "dnf",
  );

  const ctaLabel = !session.canEdit
    ? "Voir ma grille"
    : hasPrediction
      ? "Éditer ma grille"
      : "Créer ma grille";

  const media = circuitMediaFor(view.grandPrix.circuitExternalId);

  return (
    <>
      {session.score && officialResult && (
        <SessionResultReveal
          sessionId={session.id}
          status={session.status}
          label={session.label}
          total={session.score.total}
          paidHits={paidHits}
          exactHits={exactHits}
        />
      )}

      {/* Weekend hero: circuit map, identity and key facts. */}
      <section className="overflow-hidden rounded-3xl border border-borderSubtle bg-surface">
        <div className="relative h-48 overflow-hidden bg-[#070a0e] sm:h-56">
          <CircuitMap
            circuitId={view.grandPrix.circuitExternalId}
            seasonYear={view.seasonYear}
            className="p-2 opacity-90 sm:p-4"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-surface via-surface/25 to-transparent" />

          <div className="absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-4">
            <span className="rounded-lg border border-racingRed/30 bg-racingRed/15 px-2 py-1 font-mono text-[11px] font-black text-racingRedLight backdrop-blur-sm">
              R{String(view.grandPrix.round).padStart(2, "0")}
            </span>
            <StatusBadge status={session.status} />
          </div>

          <div className="absolute inset-x-0 bottom-0 p-4">
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-textMuted">
              <CountryFlag
                iso={countryIso(view.grandPrix.country)}
                label={view.grandPrix.country}
                size={18}
              />
              {view.grandPrix.country} · Manche {view.grandPrix.round} /{" "}
              {view.totalRounds}
            </p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">
              {view.grandPrix.name}
            </h1>
            <p className="mt-1 flex items-center gap-1 text-xs text-textMuted">
              <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">
                {view.grandPrix.circuitName}
              </span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
          <HeroStat label="Week-end">
            <CalendarDays className="h-3 w-3 text-textMuted" aria-hidden="true" />
            <LocalTime iso={view.grandPrix.startsAtUtc} mode="date" />
            <span className="text-textMuted">→</span>
            <LocalTime iso={view.grandPrix.endsAtUtc} mode="date" />
          </HeroStat>
          <HeroStat label="Course">
            <Clock3 className="h-3 w-3 text-textMuted" aria-hidden="true" />
            <LocalTime iso={raceSession.startsAtUtc} mode="datetime" />
          </HeroStat>
          {media && (
            <HeroStat label="Circuit">
              <Gauge className="h-3 w-3 text-textMuted" aria-hidden="true" />
              {media.lengthKm} km · {media.laps} tours
            </HeroStat>
          )}
          {media && (
            <HeroStat label="Record du tour">
              <Timer className="h-3 w-3 text-textMuted" aria-hidden="true" />
              {media.fastestLap}
            </HeroStat>
          )}
        </div>
      </section>

      {session.adjustment && (
        <section className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-rose-500/40 bg-rose-500/15 text-rose-300">
            <TrendingUp className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-rose-100">
              {session.adjustment.reason === "STREAK_CASCADE"
                ? "Série recalculée"
                : "Classement officiel modifié par la FIA"}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-rose-200/90">
              Ton score passe de {session.adjustment.oldPoints} à{" "}
              {session.adjustment.newPoints} pts (
              {signedDelta(session.adjustment.delta)}).{" "}
              <LocalTime
                iso={session.adjustment.createdAtUtc}
                mode="datetime"
                className="font-mono"
              />
            </p>
          </div>
        </section>
      )}

      <div className="space-y-3">
        <CircuitBriefing
          briefing={view.briefing}
          insights={view.circuitInsights}
        />

        <WeekendSessionRail
          sessions={view.sessions}
          extraSessions={view.extraSessions}
          selectedType={session.type}
          selectedPractice={selectedPractice}
          grandPrixId={view.grandPrix.id}
        />

        {practiceSession && <PracticeSessionPanel extra={practiceSession} />}

        {/* Session state: countdown before the lock, result status after. */}
        <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-racingRedLight">
                  {session.label}
                </span>
                <span className="font-mono text-[10px] text-textMuted">·</span>
                <LocalTime
                  iso={session.startsAtUtc}
                  mode="datetime"
                  className="font-mono text-[10px] text-textMuted"
                />
              </div>

              {session.status === "OPEN" ? (
                <div className="mt-1">
                  <span className="block text-[11px] text-textMuted">
                    Verrouillage dans
                  </span>
                  <Countdown
                    targetIso={session.lockAtUtc}
                    className="font-mono text-2xl font-black tabular-nums text-textMain"
                  />
                </div>
              ) : (
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <p className="font-mono text-xl font-black text-amber-300">
                    {STATUS_HEADLINE[session.status] ?? session.status}
                  </p>
                  {session.score && (
                    <span className="rounded-lg border border-telemetry/30 bg-telemetry/15 px-2 py-1 font-mono text-xs font-extrabold text-telemetry">
                      +{session.score.total} pts
                    </span>
                  )}
                </div>
              )}

              <p className="mt-1.5 flex items-start gap-1.5 text-[11px] text-textMuted">
                <span className="font-mono font-bold text-telemetry">
                  Règle :
                </span>
                <span>{SESSION_RULES[session.type].lockRule}.</span>
              </p>
            </div>

            <Link
              href={`/grid?${gpQuery}&session=${session.type}`}
              className="flex min-h-touch shrink-0 items-center justify-center gap-1.5 rounded-xl bg-racingRed px-4 text-xs font-extrabold text-white shadow-lg shadow-racingRed/25 transition hover:bg-[#c00500]"
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {devToolsEnabled() && (
          <DevSessionStatus
            sessionId={session.id}
            status={session.storedStatus}
            canReplayReveal={Boolean(session.score && officialResult)}
          />
        )}

        {officialResult && (
          <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-textMain">
                  Résultat officiel — {session.label}
                </h2>
                <span className="text-[11px] text-textMuted">
                  {!hasPrediction
                    ? "Aucune grille jouée sur cette séance"
                    : paidHits > 0
                      ? `${paidHits} pronostic${paidHits > 1 ? "s" : ""} payant${paidHits > 1 ? "s" : ""}`
                      : "Aucun pronostic payant sur cette séance"}
                </span>
              </div>
              <StatusBadge status={session.status} />
            </div>

            <div className="grid grid-cols-3 gap-2">
              {officialResult.podium.map(({ position, driver }) => (
                <div
                  key={driver.externalId}
                  className={`result-pop flex flex-col items-center gap-1 rounded-2xl border p-3 text-center ${
                    position === 1
                      ? "border-amber-400/40 bg-amber-400/5"
                      : "border-borderSubtle bg-bgMain"
                  }`}
                  style={{ animationDelay: `${position * 90}ms` }}
                >
                  <span
                    className={`font-mono text-[10px] font-bold ${
                      position === 1 ? "text-amber-300" : "text-textMuted"
                    }`}
                  >
                    P{position}
                  </span>
                  <DriverAvatar
                    code={driver.code}
                    headshotUrl={driver.headshotUrl}
                    teamColorHex={driver.teamColorHex}
                    size={44}
                  />
                  <span className="font-mono text-sm font-black text-textMain">
                    {driver.code}
                  </span>
                  <span className="w-full truncate text-[10px] font-bold text-textMain">
                    {driver.fullName}
                  </span>
                  <span className="w-full truncate text-[10px] text-textMuted">
                    {driver.teamName}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 border-t border-borderSubtle pt-2">
              {session.type !== "QUALIFYING" && officialResult.poleDriver && (
                <span className="flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-bgMain px-2 py-1 font-mono text-[10px]">
                  <span className="text-textMuted">POLE</span>
                  <strong className="text-textMain">
                    {officialResult.poleDriver.code}
                  </strong>
                </span>
              )}
              {officialResult.fastestLapDriver && (
                <span className="flex items-center gap-1.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-2 py-1 font-mono text-[10px]">
                  <span className="text-violet-300">MEILLEUR TOUR</span>
                  <strong className="text-textMain">
                    {officialResult.fastestLapDriver.code}
                  </strong>
                </span>
              )}
              {officialResult.nonFinishers.length > 0 && (
                <span className="flex flex-wrap items-center gap-1 rounded-lg border border-borderSubtle bg-bgMain px-2 py-1 font-mono text-[10px]">
                  <span className="text-textMuted">ABANDONS</span>
                  <strong className="text-textMain">
                    {officialResult.nonFinishers
                      .map((driver) => driver.code)
                      .join(" · ")}
                  </strong>
                </span>
              )}
            </div>

            {officialResult.classification.length > 0 && (
              <details className="group border-t border-borderSubtle pt-2">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-textMuted">
                  Classement complet
                  <ChevronDown
                    className="h-3.5 w-3.5 transition group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="mt-2 max-h-80 space-y-0.5 overflow-y-auto pr-1">
                  {officialResult.classification.map((entry) => (
                    <li
                      key={entry.driver.externalId}
                      className="flex items-center gap-2 rounded-lg px-1.5 py-1 text-[11px] odd:bg-bgMain/50"
                    >
                      <span className="w-5 shrink-0 text-right font-mono font-bold text-textMuted">
                        {entry.position ?? "—"}
                      </span>
                      <DriverAvatar
                        code={entry.driver.code}
                        headshotUrl={entry.driver.headshotUrl}
                        teamColorHex={entry.driver.teamColorHex}
                        size={22}
                      />
                      <span className="w-9 shrink-0 font-mono font-bold text-textMain">
                        {entry.driver.code}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-textMuted">
                        {entry.driver.fullName}
                      </span>
                      {entry.category !== "FINISHER" && (
                        <span className="shrink-0 rounded bg-rose-500/10 px-1 font-mono text-[9px] font-bold text-rose-300">
                          {entry.category}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        )}

        {session.analysis && (
          <SessionAnalysis analysis={session.analysis} />
        )}

        {/* Grid summary: podium picks with portraits, then the rest compactly. */}
        <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-textMain">
                Ma grille — {session.label}
              </h2>
              <span className="text-[11px] text-textMuted">
                {session.availableBets.length} paris actifs sur cette séance
              </span>
            </div>
            <span className="rounded-xl border border-telemetry/30 bg-telemetry/15 px-2.5 py-1 font-mono text-xs font-extrabold text-telemetry">
              {hasPrediction
                ? scored
                  ? `+${total} pts`
                  : `Max +${total} pts`
                : "Aucune grille"}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {topPicks.map(({ bet, meta, driver, odd, line }) => (
              <Link
                key={bet}
                href={`/grid?${gpQuery}&session=${session.type}`}
                className="flex min-h-[148px] flex-col items-center gap-1 rounded-2xl border border-borderSubtle bg-bgMain p-3 text-center transition hover:border-gray-600"
              >
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-textMuted">
                  {meta.short}
                </span>
                {driver ? (
                  <DriverAvatar
                    code={driver.code}
                    headshotUrl={driver.headshotUrl}
                    teamColorHex={driver.teamColorHex}
                    size={46}
                  />
                ) : (
                  <span className="grid h-[46px] w-[46px] place-items-center rounded-full border border-dashed border-borderSubtle font-mono text-sm font-bold text-textMuted">
                    ?
                  </span>
                )}
                <span className="mt-0.5 font-mono text-sm font-black text-textMain">
                  {driver?.code ?? "—"}
                </span>
                <span className="w-full truncate text-[10px] text-textMuted">
                  {driver?.teamName ?? "Choisir"}
                </span>
                <span className="font-mono text-[10px] font-bold text-telemetry">
                  {odd ?? "—"}
                </span>
                {line && (
                  <span
                    className={`mt-0.5 rounded border px-1.5 py-0.5 font-mono text-[9px] font-bold ${OUTCOME_CLASS[line.outcome]}`}
                  >
                    {OUTCOME_LABEL[line.outcome]}
                    {line.points > 0 ? ` · +${line.points}` : ""}
                  </span>
                )}
              </Link>
            ))}
          </div>

          {remainingPicks.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t border-borderSubtle pt-2">
              {remainingPicks.map(({ bet, driver }) => (
                <span
                  key={bet}
                  className="flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-bgMain px-2 py-1 font-mono text-[10px]"
                >
                  <span className="text-textMuted">
                    P{bet.slice(1)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="h-2 w-0.5 rounded-full"
                    style={{ backgroundColor: driver.teamColorHex }}
                  />
                  <strong className="text-textMain">{driver.code}</strong>
                </span>
              ))}
            </div>
          )}

          {otherBets.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-t border-borderSubtle pt-2">
              {otherBets.map((bet) => {
                const driverId = prediction?.[bet];
                const driver = driverId
                  ? driversByExternal.get(driverId)
                  : undefined;
                const meta = betMetaFor(bet, session.type);
                const odd = driver
                  ? oddForBet(oddsByDriver.get(driver.externalId), bet)
                  : null;
                const line = scoreLineByBet.get(bet);
                return (
                  <span
                    key={bet}
                    className="flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-bgMain px-2 py-1 font-mono text-[10px]"
                  >
                    <span className="text-textMuted">{meta.short}</span>
                    <strong className="text-textMain">
                      {driver?.code ?? "—"}
                    </strong>
                    <span className="text-telemetry">{odd ?? "—"}</span>
                    {line && (
                      <span
                        className={`rounded border px-1 font-bold ${OUTCOME_CLASS[line.outcome]}`}
                      >
                        {OUTCOME_LABEL[line.outcome]}
                        {line.points > 0 ? ` +${line.points}` : ""}
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          )}

          {!hasPrediction && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-borderSubtle bg-bgMain px-3 py-2.5">
              <span className="text-[11px] text-textMuted">
                Aucune grille enregistrée pour cette séance.
              </span>
              <Link
                href={`/grid?${gpQuery}&session=${session.type}`}
                className="flex min-h-touch items-center gap-1.5 text-[11px] font-bold text-telemetry"
              >
                {session.canEdit ? "Commencer" : "Voir la séance"}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>

        <details className="group rounded-2xl border border-borderSubtle bg-surface p-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
            <span className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
              {scored
                ? `Détail du score (${session.score?.status})`
                : "Simulateur de gain max"}
            </span>
            <span className="flex items-center gap-2 font-mono text-base font-black text-telemetry">
              {total > 0 ? "+" : ""}
              {total} pts
              <ChevronDown
                className="h-4 w-4 text-textMuted transition group-open:rotate-180"
                aria-hidden="true"
              />
            </span>
          </summary>
          <div className="mt-3 border-t border-borderSubtle pt-3">
            <BreakdownPanel
              embedded
              sessionType={session.type}
              potential={session.potential}
              score={session.score}
              drivers={view.drivers}
            />
          </div>
        </details>
      </div>
    </>
  );
}
