import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { SeasonView } from "@/components/calendar/season-view";
import { SeasonRefresh } from "@/components/live/season-refresh";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getCalendarView } from "@/lib/calendar";
import { getProfileAppearance } from "@/lib/profile";

export const metadata: Metadata = { title: "Saison" };
export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ driver?: string | string[]; season?: string | string[] }>;
};

export default async function CalendarPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const requestedDriver = Array.isArray(params.driver)
    ? params.driver[0]
    : params.driver;
  const requestedSeason = Array.isArray(params.season)
    ? params.season[0]
    : params.season;

  const [view, appearance] = await Promise.all([
    getCalendarView(
      user.id,
      new Date(),
      requestedSeason && /^\d{4}$/.test(requestedSeason)
        ? Number(requestedSeason)
        : undefined,
    ),
    getProfileAppearance(user.id),
  ]);

  if (!view) {
    return (
      <>
        <PageHeader
          eyebrow="Vue 04 · Saison"
          title="Saison"
          description="Calendrier, classement pilotes et constructeurs officiels."
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <h2 className="text-sm font-extrabold text-textMain">
            Aucune saison active
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Le programme de la saison arrive bientôt.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <SeasonRefresh seasonYear={view.seasonYear} version={view.version} />
      <PageHeader
        eyebrow={`Vue 04 · Saison ${view.seasonYear}`}
        title="Saison"
        description="Calendrier, classement pilotes et constructeurs officiels."
        right={
          <span className="rounded-full border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
            {view.totalRounds} manches
          </span>
        }
      />
      <SeasonView
        view={view}
        initialDriverId={requestedDriver ?? null}
        favoriteDriver={appearance.favoriteDriver}
        favoriteTeam={appearance.favoriteTeam}
      />
    </>
  );
}
