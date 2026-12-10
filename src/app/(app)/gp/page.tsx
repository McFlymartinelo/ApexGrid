import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Flag, TrendingUp } from "lucide-react";

import { DevSessionStatus } from "@/components/dev/dev-session-status";
import { BreakdownPanel } from "@/components/grid/breakdown-panel";
import { betMetaFor, oddForBet } from "@/components/grid/bet-meta";
import { Countdown } from "@/components/grid/countdown";
import { LocalTime } from "@/components/grid/local-time";
import { SessionPills } from "@/components/grid/session-pills";
import { StatusBadge } from "@/components/grid/status-badge";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { SESSION_RULES } from "@/lib/domain";
import { devToolsEnabled } from "@/lib/flags";
import { PODIUM_SLOTS } from "@/lib/grid-picks";
import { signedDelta } from "@/lib/results/adjustments";
import { getWeekendView } from "@/lib/weekend";

export const metadata: Metadata = { title: "Week-end GP" };
export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ session?: string | string[]; gp?: string | string[] }>;
};

export default async function GrandPrixPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const requested = Array.isArray(params.session)
    ? params.session[0]
    : params.session;
  const requestedGp = Array.isArray(params.gp) ? params.gp[0] : params.gp;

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

  const otherBets = session.availableBets.filter(
    (bet) => bet === "pole" || bet === "fastest_lap" || bet === "dnf",
  );

  const ctaLabel = !session.canEdit
    ? "Voir ma grille"
    : hasPrediction
      ? "Éditer ma grille"
      : "Créer ma grille";

  const roundLabel =
    view.totalRounds >= view.grandPrix.round
      ? `Manche ${view.grandPrix.round} / ${view.totalRounds} · ${view.grandPrix.country}`
      : `Manche ${view.grandPrix.round} · ${view.grandPrix.country}`;

  return (
    <>
      <PageHeader
        eyebrow={roundLabel}
        title="Week-end GP"
        description="Séance active, verrouillage et gain potentiel du week-end."
        right={<StatusBadge status={session.status} />}
      />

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

      <section className="relative space-y-3.5 overflow-hidden rounded-2xl border border-borderSubtle bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-textMuted">
            {session.label}
          </span>
          <span className="font-mono text-[11px] text-textMuted">
            Saison {view.seasonYear}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-borderSubtle bg-gradient-to-br from-racingRed/80 to-orange-500/70 text-white">
            <Flag className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-black tracking-tight text-textMain">
              {view.grandPrix.name}
            </h1>
            <p className="truncate text-[11px] text-textMuted">
              {view.grandPrix.circuitName} • Horaire local (
              <LocalTime iso={session.startsAtUtc} className="font-mono" />)
            </p>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-borderSubtle bg-bgMain p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block font-mono text-[11px] uppercase text-textMuted">
                {session.status === "OPEN"
                  ? `Verrouillage (${session.label}) dans`
                  : `Statut effectif : ${session.status}`}
              </span>
              {session.status === "OPEN" ? (
                <Countdown
                  targetIso={session.lockAtUtc}
                  className="text-lg font-mono font-extrabold tabular-nums text-textMain"
                />
              ) : (
                <span className="text-lg font-mono font-extrabold text-amber-300">
                  {session.status === "LOCKED"
                    ? "SÉANCE VERROUILLÉE"
                    : session.status === "PROVISIONAL"
                      ? "RÉSULTATS PROVISOIRES"
                      : "RÉSULTATS FINAUX"}
                </span>
              )}
            </div>
            <Link
              href={`/grid?${gpQuery}&session=${session.type}`}
              className="flex min-h-touch items-center justify-center gap-1.5 rounded-xl bg-racingRed px-4 text-xs font-extrabold text-white shadow-lg shadow-racingRed/25 transition hover:bg-[#c00500]"
            >
              {ctaLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
          <div className="flex items-start gap-1.5 border-t border-borderSubtle pt-2 text-[11px] text-textMuted">
            <span className="font-mono font-bold text-telemetry">Règle :</span>
            <span>{SESSION_RULES[session.type].lockRule}.</span>
          </div>
        </div>
      </section>

      <SessionPills
        sessions={view.sessions}
        selectedType={session.type}
        basePath="/gp"
        extraParams={{ gp: view.grandPrix.id }}
      />

      {devToolsEnabled() && (
        <DevSessionStatus
          sessionId={session.id}
          status={session.storedStatus}
        />
      )}

      <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-textMain">
              Ma Grille — {session.label}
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
          {PODIUM_SLOTS.map((bet) => {
            const driverId = prediction?.[bet];
            const driver = driverId
              ? driversByExternal.get(driverId)
              : undefined;
            const odd = driver
              ? oddForBet(oddsByDriver.get(driver.externalId), bet)
              : null;

            return (
              <Link
                key={bet}
                href={`/grid?${gpQuery}&session=${session.type}`}
                className="min-h-[76px] rounded-xl border border-borderSubtle bg-bgMain p-2.5 transition hover:border-gray-600"
              >
                <span className="mb-1 flex items-center justify-between font-mono text-[11px]">
                  <span className="font-bold text-textMuted">
                    {betMetaFor(bet, session.type).short}
                  </span>
                  <span className="font-bold text-telemetry">
                    {odd ?? "—"}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  {driver && (
                    <span
                      aria-hidden="true"
                      className="h-4 w-1 rounded-full"
                      style={{ backgroundColor: driver.teamColorHex }}
                    />
                  )}
                  <span className="truncate font-black text-sm text-textMain">
                    {driver?.code ?? "—"}
                  </span>
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-textMuted">
                  {driver?.teamName ?? "Choisir"}
                </span>
              </Link>
            );
          })}
        </div>

        {otherBets.length > 0 ? (
          <div className="flex flex-wrap gap-2 border-t border-borderSubtle pt-2 font-mono text-[11px]">
            {otherBets.map((bet) => {
              const driverId = prediction?.[bet];
              const driver = driverId
                ? driversByExternal.get(driverId)
                : undefined;
              const meta = betMetaFor(bet, session.type);
              return (
                <span
                  key={bet}
                  className="rounded-lg border border-borderSubtle bg-bgMain px-2.5 py-1"
                >
                  {meta.short} :{" "}
                  <strong className="text-textMain">
                    {driver?.code ?? "—"}
                  </strong>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="rounded-xl border border-borderSubtle bg-bgMain px-3 py-2 text-[11px] font-mono text-textMuted">
            Qualifications : uniquement le top 3 (P1, P2, P3).
          </p>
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

      <BreakdownPanel
        sessionType={session.type}
        potential={session.potential}
        score={session.score}
        drivers={view.drivers}
      />
    </>
  );
}
