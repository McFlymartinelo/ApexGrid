import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ChallengesPanel } from "@/components/games/challenges-panel";
import { QuizGame } from "@/components/games/quiz-game";
import { PaddockSection } from "@/components/grid/paddock-section";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getChallengesView } from "@/lib/challenges-service";
import { getWeekendView } from "@/lib/weekend";

export const metadata: Metadata = { title: "Jeux" };
export const dynamic = "force-dynamic";

export default async function GamesPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const now = new Date();
  const [weekend, challenges] = await Promise.all([
    getWeekendView(user.id, "RACE", now),
    getChallengesView(user.id, now),
  ]);

  const race =
    weekend?.sessions.find((session) => session.type === "RACE") ?? null;
  const lockReached = race
    ? now.getTime() >= new Date(race.lockAtUtc).getTime()
    : false;

  const quizDrivers = (weekend?.drivers ?? [])
    .filter((driver) => driver.isActive)
    .map((driver) => ({
      externalId: driver.externalId,
      code: driver.code,
      fullName: driver.fullName,
      teamName: driver.teamName,
      teamColorHex: driver.teamColorHex,
    }));

  return (
    <>
      <PageHeader
        eyebrow="Vue 06 · Jeux"
        title="Jeux"
        description="Quiz, défis entre membres et paris bonus : du plaisir hors championnat."
      />

      <QuizGame drivers={quizDrivers} />

      {challenges ? (
        <ChallengesPanel view={challenges} />
      ) : (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <h2 className="text-sm font-extrabold text-textMain">
            Aucune course à défier
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Les défis apparaissent dès qu&apos;une course est au calendrier de
            la saison active.
          </p>
        </section>
      )}

      {race?.paddock ? (
        <PaddockSection
          sessionId={race.id}
          paddock={race.paddock}
          drivers={weekend?.drivers ?? []}
          editable={race.canEdit && !lockReached}
        />
      ) : (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <h2 className="text-sm font-extrabold text-textMain">
            Paris bonus
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Duel coéquipiers, Safety Car, abandons : les trois paris bonus
            ouvrent avec les cotes du week-end, directement sur Ma Grille.
          </p>
        </section>
      )}
    </>
  );
}
