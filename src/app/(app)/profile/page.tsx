import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Award, Flame, Flag, Medal, TrendingUp, Users } from "lucide-react";

import { AppearanceEditor } from "@/components/profile/appearance-editor";
import { DisplayNameForm } from "@/components/profile/display-name-form";
import { LogoutButton } from "@/components/profile/logout-button";
import { SeasonPicksPanel } from "@/components/profile/season-picks-panel";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { TeamLogo } from "@/components/ui/team-logo";
import { UserAvatar } from "@/components/ui/user-avatar";
import { PageHeader } from "@/components/ui/page-header";
import { getCurrentUser } from "@/lib/auth/current-user";
import { SESSION_LABELS } from "@/lib/domain";
import { getProfileAppearance, getProfileStats } from "@/lib/profile";
import { getSeasonPicksView } from "@/lib/season-picks-service";

export const metadata: Metadata = { title: "Profil" };
export const dynamic = "force-dynamic";

function StatTile({
  icon,
  label,
  value,
  hint,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-borderSubtle bg-surface p-3">
      <span className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-textMuted">
        {icon}
        {label}
      </span>
      <span className="mt-1 block font-mono text-xl font-black text-telemetry">
        {value}
      </span>
      {hint ? (
        <span className="mt-0.5 block truncate text-[11px] text-textMuted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export default async function ProfilePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [stats, picksView, appearance] = await Promise.all([
    getProfileStats(user.id),
    getSeasonPicksView(user.id),
    getProfileAppearance(user.id),
  ]);
  const favDriver = picksView?.drivers.find(
    (d) => d.externalId === appearance.favoriteDriver,
  );
  const favTeam = picksView?.constructors.find(
    (c) => c.teamName === appearance.favoriteTeam,
  );

  return (
    <>
      <PageHeader
        eyebrow={
          stats.seasonYear ? `Vue 05 · Saison ${stats.seasonYear}` : "Vue 05 · Profil"
        }
        title="Profil"
        description="Ton compte, tes statistiques et tes pronostics de saison."
      />

      <section className="flex items-center gap-4 rounded-2xl border border-borderSubtle bg-surface p-4">
        <UserAvatar
          userId={user.id}
          seed={user.avatarSeed}
          color={user.avatarColor}
          version={user.avatarVersion}
          size={64}
        />
        <div className="min-w-0 flex-1">
          <DisplayNameForm initialName={user.displayName} />
          <p className="mt-0.5 truncate text-[11px] text-textMuted">
            {user.email}
          </p>
        </div>
      </section>

      <section aria-label="Statistiques" className="grid grid-cols-2 gap-2.5">
        <StatTile
          icon={<Medal className="h-3.5 w-3.5" aria-hidden="true" />}
          label="Points"
          value={String(stats.totalPoints)}
          hint="Total de la saison"
        />
        <StatTile
          icon={<Flag className="h-3.5 w-3.5" aria-hidden="true" />}
          label="Sessions"
          value={String(stats.scoredSessions)}
          hint="Notées cette saison"
        />
        <StatTile
          icon={<Award className="h-3.5 w-3.5" aria-hidden="true" />}
          label="Meilleur score"
          value={stats.best ? String(stats.best.points) : "—"}
          hint={
            stats.best
              ? `${stats.best.grandPrixName} · ${SESSION_LABELS[stats.best.sessionType]}`
              : "Pas encore de score"
          }
        />
        <StatTile
          icon={<Users className="h-3.5 w-3.5" aria-hidden="true" />}
          label="Ligues"
          value={String(stats.leaguesCount)}
        />
        <StatTile
          icon={<TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />}
          label="Moyenne"
          value={String(stats.averagePoints)}
          hint="Points par session"
        />
        <StatTile
          icon={<Flame className="h-3.5 w-3.5" aria-hidden="true" />}
          label="Série"
          value={String(stats.streak)}
          hint="Courses d'affilée"
        />
      </section>

      {favDriver || favTeam ? (
        <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-borderSubtle bg-surface p-4">
          {favDriver ? (
            <div className="flex items-center gap-2.5">
              <DriverAvatar
                code={favDriver.code}
                headshotUrl={favDriver.headshotUrl}
                teamColorHex={favDriver.teamColorHex}
                size={40}
              />
              <span>
                <span className="block font-mono text-[11px] uppercase text-textMuted">
                  Pilote favori
                </span>
                <span className="block text-xs font-extrabold text-textMain">
                  {favDriver.fullName}
                </span>
              </span>
            </div>
          ) : null}
          {favTeam && picksView ? (
            <div className="flex items-center gap-2.5">
              <TeamLogo
                teamName={favTeam.teamName}
                seasonYear={picksView.seasonYear}
                teamColorHex={favTeam.teamColorHex}
                size={40}
              />
              <span>
                <span className="block font-mono text-[11px] uppercase text-textMuted">
                  Écurie favorite
                </span>
                <span className="block text-xs font-extrabold text-textMain">
                  {favTeam.teamName}
                </span>
              </span>
            </div>
          ) : null}
        </section>
      ) : null}

      {stats.leagueRanks.length > 0 ? (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <h2 className="text-sm font-extrabold text-textMain">Mes ligues</h2>
          <ul className="mt-2 space-y-1.5">
            {stats.leagueRanks.map((league) => (
              <li
                key={league.leagueId}
                className="flex items-center justify-between rounded-xl border border-borderSubtle bg-bgMain px-3 py-2 text-xs"
              >
                <span className="truncate font-extrabold text-textMain">
                  {league.name}
                </span>
                <span className="font-mono font-bold text-telemetry">
                  {league.rank}
                  <span className="text-textMuted">/{league.members}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <AppearanceEditor
        userId={user.id}
        seed={user.avatarSeed}
        initialColor={appearance.avatarColor}
        initialVersion={user.avatarVersion ?? null}
        initialDriver={appearance.favoriteDriver}
        initialTeam={appearance.favoriteTeam}
        picks={picksView}
      />

      {stats.badges.length > 0 ? (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
          <h2 className="text-sm font-extrabold text-textMain">Badges</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {stats.badges.map((badge) => (
              <li
                key={badge.type}
                className="rounded-full border border-borderSubtle bg-bgMain px-3 py-1 text-[11px] font-bold text-textMain"
              >
                {badge.label}
                <span className="ml-1.5 font-mono text-telemetry">×{badge.count}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {picksView ? (
        <SeasonPicksPanel view={picksView} />
      ) : (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-4 text-[11px] text-textMuted">
          Aucune saison active : les pronostics de saison apparaîtront dès
          qu'une saison est créée.
        </section>
      )}

      <LogoutButton />
    </>
  );
}
