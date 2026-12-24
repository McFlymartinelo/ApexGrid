import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Crown, Users } from "lucide-react";

import { AwardPanel } from "@/components/leagues/award-panel";
import { CopyInviteCode } from "@/components/leagues/copy-invite-code";
import { LeagueActions } from "@/components/leagues/league-actions";
import { LiveLeaderboard } from "@/components/leagues/live-leaderboard";
import { MemberGridCard } from "@/components/leagues/member-grid-card";
import { TeamsPanel } from "@/components/leagues/teams-panel";
import { SeasonRefresh } from "@/components/live/season-refresh";
import { LeagueRaceReplay } from "@/components/results/league-race-replay";
import { SessionPills } from "@/components/grid/session-pills";
import { StatusBadge } from "@/components/grid/status-badge";
import { UserAvatar } from "@/components/ui/user-avatar";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { getLeaguesView } from "@/lib/leagues";

export const metadata: Metadata = { title: "Ligues" };
export const dynamic = "force-dynamic";

const SEGMENTS = [
  { key: "ranking", label: "Classement" },
  { key: "teams", label: "Équipes" },
  { key: "live", label: "Direct" },
  { key: "badges", label: "Badges" },
] as const;
type Segment = (typeof SEGMENTS)[number]["key"];

type PageProps = {
  searchParams: Promise<{
    league?: string | string[];
    session?: string | string[];
    segment?: string | string[];
  }>;
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function parseSegment(value: string | undefined): Segment {
  return SEGMENTS.some((segment) => segment.key === value)
    ? (value as Segment)
    : "ranking";
}

export default async function LeaguesPage({ searchParams }: PageProps) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const params = await searchParams;
  const segment = parseSegment(first(params.segment));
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
          description="Classement, équipes, direct et badges de la saison."
        />
        <section className="rounded-2xl border border-borderSubtle bg-surface p-5">
          <h2 className="text-sm font-extrabold text-textMain">
            Aucune saison active
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
            Les ligues ouvriront avec la prochaine saison.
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
          description="Classement, équipes, direct et badges de la saison."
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
      <SeasonRefresh seasonYear={view.seasonYear} version={view.version} />
      <PageHeader
        eyebrow="Vue 03 · Entre amis"
        title="Ligues"
        description="Classement, équipes, direct et badges de la saison."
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
            if (segment !== "ranking") query.set("segment", segment);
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

      <nav
        aria-label="Sections de la ligue"
        className="grid grid-cols-4 gap-1 rounded-2xl border border-borderSubtle bg-surface p-1"
      >
        {SEGMENTS.map((item) => {
          const query = new URLSearchParams({ league: selectedLeague.id });
          if (selectedType) query.set("session", selectedType);
          query.set("segment", item.key);
          const active = segment === item.key;
          return (
            <Link
              key={item.key}
              href={`/leagues?${query.toString()}`}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-touch items-center justify-center rounded-xl text-xs font-extrabold transition ${
                active
                  ? "bg-racingRed text-white"
                  : "text-textMuted hover:bg-bgMain hover:text-textMain"
              }`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {view.live?.snapshot && segment !== "live" && (
        <Link
          href={(() => {
            const query = new URLSearchParams({
              league: selectedLeague.id,
              segment: "live",
            });
            if (selectedType) query.set("session", selectedType);
            return `/leagues?${query.toString()}`;
          })()}
          className="flex min-h-touch items-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/5 px-4 py-2.5 text-[11px] text-rose-100 transition hover:bg-rose-500/10"
        >
          <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
          <span className="font-extrabold">En direct</span>
          <span className="text-rose-200/80">
            · {view.live.sessionLabel} — voir le classement estimé
          </span>
        </Link>
      )}

      {/* The live hands over to the result where the player is watching. */}
      {view.race &&
        (segment === "ranking" || (segment === "live" && !view.live)) && (
        <LeagueRaceReplay
          key={`${view.race.leagueId}:${view.race.sessionId}`}
          race={view.race}
        />
      )}

      {segment === "ranking" && (
        <>

      <section className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
        <div className="flex items-center justify-between gap-2 border-b border-borderSubtle bg-bgMain/80 px-4 py-2.5 font-mono text-[11px] uppercase text-textMuted">
          <span>Classement</span>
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
                <UserAvatar
                  userId={member.userId}
                  seed={member.avatarSeed}
                  color={member.avatarColor}
                  version={member.avatarVersion}
                  size={32}
                  className={member.isMe ? "ring-2 ring-racingRed" : ""}
                />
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
                    Dernière séance : {member.lastFinalPoints} pts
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
            Certains points sont provisoires et peuvent encore changer.
          </p>
        )}
      </section>

      {selectedSession && view.weekend ? (
        <>
          <SessionPills
            sessions={view.weekend.sessions}
            selectedType={selectedSession.type}
            basePath="/leagues"
            extraParams={{ league: selectedLeague.id, segment }}
          />

          <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-textMain">
                  Grilles — {selectedSession.label}
                </h2>
                <p className="mt-0.5 text-[11px] leading-relaxed text-textMuted">
                  {new Date(selectedSession.revealAtUtc).getTime() > Date.now()
                    ? selectedSession.type === "RACE"
                      ? "Les grilles des autres seront visibles 5 minutes avant le départ."
                      : "Les grilles des autres seront visibles à la fermeture des pronostics."
                    : "Toutes les grilles et les jokers sont visibles."}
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
      )}

      {segment === "teams" &&
        (view.teams ? (
          <TeamsPanel leagueId={selectedLeague.id} teams={view.teams} />
        ) : (
          <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
            <h2 className="text-sm font-extrabold text-textMain">
              Équipes indisponibles
            </h2>
            <p className="mt-1 text-[11px] text-textMuted">
              Le classement par équipes sera bientôt de retour.
            </p>
          </section>
        ))}

      {segment === "live" &&
        (view.live?.snapshot ? (
          <LiveLeaderboard
            key={view.live.sessionId}
            sessionId={view.live.sessionId}
            leagueId={selectedLeague.id}
            sessionLabel={view.live.sessionLabel}
            initialSnapshot={view.live.snapshot}
          />
        ) : (
          <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-textMain">
              <span className="h-2 w-2 rounded-full bg-textMuted" />
              Direct
            </h2>
            <p className="mt-1 text-[11px] leading-relaxed text-textMuted">
              {view.live?.waitingReason === "NO_LIVE_STATE"
                ? "Le direct commence dans un instant."
                : view.live?.waitingReason === "NOT_REVEALED"
                  ? "Le direct sera visible dès que les grilles seront révélées."
                  : view.live?.waitingReason === "NOT_MEMBER"
                    ? "Accès réservé aux membres de la ligue."
                    : view.live?.waitingReason === "NOT_LIVE_SESSION"
                      ? "Cette séance n'est pas suivie en direct."
                      : "Aucune séance en direct pour le moment."}
            </p>
          </section>
        ))}

      {segment === "badges" &&
        (selectedSession?.type === "RACE" ? (
          <AwardPanel awards={view.weekendAwards} />
        ) : (
          <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
            <h2 className="text-sm font-extrabold text-textMain">
              Badges du week-end
            </h2>
            <p className="mt-1 text-[11px] text-textMuted">
              Les badges apparaissent après la course, une fois les scores
              calculés.
            </p>
          </section>
        ))}
    </>
  );
}
