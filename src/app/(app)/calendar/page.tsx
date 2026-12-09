import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CalendarTimeline } from "@/components/calendar/calendar-timeline";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getCalendarView } from "@/lib/calendar";

export const metadata: Metadata = { title: "Calendrier" };
export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const view = await getCalendarView(user.id);

  if (!view) {
    return (
      <>
        <PageHeader
          eyebrow="Vue 04 · Saison"
          title="Calendrier"
          description="Manches passées, en cours et à venir, dans le fuseau de ton navigateur."
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <h2 className="text-sm font-extrabold text-textMain">
            Aucune saison active
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Lance le seed ou la synchronisation du calendrier pour créer une
            saison.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={`Vue 04 · Saison ${view.seasonYear}`}
        title="Calendrier"
        description="Manches passées, en cours et à venir, dans le fuseau de ton navigateur."
        right={
          <span className="rounded-full border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
            {view.totalRounds} manches
          </span>
        }
      />
      <CalendarTimeline view={view} />
    </>
  );
}
