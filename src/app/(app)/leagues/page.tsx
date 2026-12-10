import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Crown, Users } from "lucide-react";

import { AwardPanel } from "@/components/leagues/award-panel";
import { CopyInviteCode } from "@/components/leagues/copy-invite-code";
import { LeagueActions } from "@/components/leagues/league-actions";
import { MemberGridCard } from "@/components/leagues/member-grid-card";
import { SessionPills } from "@/components/grid/session-pills";
import { StatusBadge } from "@/components/grid/status-badge";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getLeaguesView } from "@/lib/leagues";

export const metadata: Metadata = { title: "Ligues" };
export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{
    league?: string | string[];
    session?: string | string[];
  }>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function LeaguesPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const view = await getLeaguesView(user.id, {
    leagueId: first(params.league),
    sessionType: first(params.session),
  });

  if (!view) {
    return (
      <>
        <PageHeader
          eyebrow="Vue 03 · Entre amis"
          title="Ligues"
          description="Classement de la saison et grilles des membres."
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <h2 className="text-sm font-extrabold text-textMain">
            Aucune saison active
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Lance <code className="font-mono">npm run db:seed</code> en
            développement pour créer la saison de test.
          </p>
        </section>
      </>
    );
  }

  if (view.leagues.length === 0 || !view.selectedLeague) {
    return (
      <>
        <PageHeader
          eyebrow="Vue 03 · Entre amis"
          title="Ligues"
          description="Classement de la saison et grilles des membres."
          right={
            <span className="rounded-full border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
              Saison {view.seasonYear}
            </span>
          }
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <span className="grid h-11 w-11 place-items-center rounded-xl border border-telemetry/30 bg-telemetry/10 text-telemetry">
            <Users className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 className="mt-3 text-sm font-extrabold text-textMain">
            Aucune ligue pour l&apos;instant
          </h2>
          <p className="mt-1 max-w-lg text-[11px] leading-relaxed text-textMuted">
            Crée une ligue privée ou rejoins tes amis avec un code à 8
            caractères. Les grilles des membres sont masquées avant le
            verrouillage.
          </p>
          <div className="mt-4">
            <LeagueActions />
          </div>
        </section>
      </>
    );
  }

  const selectedLeague = view.selectedLeague;
  const selectedSession = view.selectedSession;
  const selectedType = selectedSession?.type;

  return (
    <>
      <PageHeader
        eyebrow="Vue 03 · Entre amis"
        title="Ligues"
        description="Classement de la saison et grilles des membres."
        right={
          <span className="rounded-full border border-borderSubtle bg-surface px-2.5 py-1 font-mono text-[11px] font-bold text-textMuted">
            Saison {view.seasonYear}
          </span>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {view.leagues.map((league) => {
            const active = league.id === selectedLeague.id;
            const query = new URLSearchParams({ league: league.id });
            if (selectedType) query.set("session", selectedType);
            return (
              <Link
                key={league.id}
                href={`/leagues?${query.toString()}`}
                aria-current={active ? "page" : undefined}
                className={`min-h-touch whitespace-nowrap rounded-xl border px-3.5 text-xs font-bold transition ${
                  active
                    ? "border-racingRed bg-racingRed text-white"
                    : "border-borderSubtle bg-surface text-textMuted hover:text-textMain"
                }`}
              >
                {league.name}
              </Link>
            );
          })}
        </div>
        <LeagueActions />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <CopyInviteCode code={selectedLeague.inviteCode} />
        <span className="font-mono text-[11px] text-textMuted">
          {view.ranking.length} membre{view.ranking.length > 1 ? "s" : ""}
        </span>
      </div>

      <section className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
        <div className="flex items-center justify-between gap-2 border-b border-borderSubtle bg-bgMain/80 px-4 py-2.5 font-mono text-[11px] uppercase text-textMuted">
          <span>Classement · dernier FINAL, puis A→Z</span>
          <span>Points saison</span>
        </div>
        <div className="divide-y divide-borderSubtle">
          {view.ranking.map((member, index) => (
            <div
              key={member.userId}
              className={`flex items-center justify-between gap-2 px-4 py-3 ${
                member.isMe ? "bg-racingRed/10" : ""
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`w-5 font-mono text-xs font-black ${
                    index === 0 ? "text-amber-400" : "text-textMuted"
                  }`}
                >
                  {index + 1}
                </span>
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${
                    member.isMe
                      ? "bg-racingRed text-white"
                      : "border border-borderSubtle bg-bgMain text-textMain"
                  }`}
                >
                  {member.avatarSeed.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-extrabold text-textMain">
                      {member.displayName}
                    </span>
                    {member.isMe && (
                      <span className="rounded bg-telemetry/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-telemetry">
                        Moi
                      </span>
                    )}
                    {member.isOwner && (
                      <Crown
                        className="h-3.5 w-3.5 shrink-0 text-amber-400"
                        aria-label="Propriétaire de la ligue"
                      />
                    )}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-textMuted">
                    Dernier FINAL : {member.lastFinalPoints} pts
                    {member.provisional && " · provisoire"}
                  </span>
                </div>
              </div>
              <span className="shrink-0 font-mono text-sm font-black text-textMain">
                {member.totalPoints} pts
              </span>
            </div>
          ))}
        </div>
        {view.hasProvisionalScores && (
          <p className="border-t border-borderSubtle bg-bgMain/60 px-4 py-2 text-[11px] text-amber-300/80">
            Des points provisoires sont inclus. Ils seront confirmés au passage
            en FINAL.
          </p>
        )}
      </section>

      {selectedSession?.type === "RACE" && (
        <AwardPanel awards={view.weekendAwards} />
      )}

      {selectedSession && view.weekend ? (
        <>
          <SessionPills
            sessions={view.weekend.sessions}
            selectedType={selectedSession.type}
            basePath="/leagues"
            extraParams={{ league: selectedLeague.id }}
          />

          <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-textMain">
                  Grilles — {selectedSession.label}
                </h2>
                <p className="mt-0.5 text-[11px] leading-relaxed text-textMuted">
                  {new Date(selectedSession.revealAtUtc).getTime() > Date.now()
                    ? "Champs des autres joueurs absents de la réponse jusqu'à reveal_at_utc (verrouillage, ou départ − 5 min en course)."
                    : `Révélation passée (${selectedSession.status}) : grilles et jokers visibles par les membres de la ligue.`}
                </p>
              </div>
              <StatusBadge status={selectedSession.status} />
            </div>

            <div className="space-y-2">
              {view.memberGrids.map((member, index) => (
                <MemberGridCard
                  key={member.userId}
                  member={member}
                  session={selectedSession}
                  drivers={view.weekend?.drivers ?? []}
                  rank={index + 1}
                  grandPrixId={view.weekend!.grandPrix.id}
                />
              ))}
            </div>
          </section>
        </>
      ) : (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <h2 className="text-sm font-extrabold text-textMain">
            Aucune séance active
          </h2>
          <p className="mt-1 text-[11px] text-textMuted">
            Les grilles des membres apparaîtront dès qu&apos;un week-end sera
            programmé.
          </p>
        </section>
      )}
    </>
  );
}
