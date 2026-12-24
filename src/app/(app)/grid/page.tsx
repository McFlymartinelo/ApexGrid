import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { DevSessionStatus } from "@/components/dev/dev-session-status";
import { GridEditor } from "@/components/grid/grid-editor";
import { SessionPills } from "@/components/grid/session-pills";
import { StatusBadge } from "@/components/grid/status-badge";
import { SeasonRefresh } from "@/components/live/season-refresh";
import { GridArrivalReplay } from "@/components/results/grid-arrival-replay";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { devToolsEnabled } from "@/lib/flags";
import { buildGridArrival } from "@/lib/grid-arrival";
import { getWeekendView } from "@/lib/weekend";

export const metadata: Metadata = { title: "Ma Grille" };
export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ session?: string | string[]; gp?: string | string[] }>;
};

export default async function GridPage({ searchParams }: PageProps) {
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
          eyebrow="Vue 02 · Pronostics"
          title="Ma Grille"
          description="Aucune séance disponible pour le moment."
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <h2 className="text-sm font-extrabold text-textMain">
            Rien à pronostiquer pour l&apos;instant
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Le programme de la saison arrive bientôt.
          </p>
        </section>
      </>
    );
  }

  const session =
    view.sessions.find((item) => item.type === view.selectedSessionType) ??
    view.sessions[0]!;
  const arrival = buildGridArrival({
    sessionType: session.type,
    picks: session.prediction,
    score: session.score,
    result: session.officialResult,
    drivers: view.drivers,
    seasonYear: view.seasonYear,
  });

  return (
    <>
      <SeasonRefresh seasonYear={view.seasonYear} version={view.version} />
      <PageHeader
        eyebrow="Vue 02 · Pronostics"
        title={`Ma Grille — ${session.label}`}
        description={`${view.grandPrix.name} · ${session.availableBets.length} pronostics`}
        right={<StatusBadge status={session.status} />}
      />

      <SessionPills
        sessions={view.sessions}
        selectedType={session.type}
        basePath="/grid"
        extraParams={{ gp: view.grandPrix.id }}
      />

      {devToolsEnabled() && (
        <DevSessionStatus
          sessionId={session.id}
          status={session.storedStatus}
        />
      )}

      {arrival && (
        <GridArrivalReplay
          key={`arrival:${session.id}`}
          sessionId={session.id}
          title={`${view.grandPrix.name}, ${session.label}`}
          arrival={arrival}
        />
      )}

      <GridEditor key={session.id} view={view} session={session} />
    </>
  );
}
