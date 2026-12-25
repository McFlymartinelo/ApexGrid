"use client";

import { Crown } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { GridCar } from "@/components/grid/grid-car";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { useCarImage } from "@/components/ui/use-car-image";
import { UserAvatar } from "@/components/ui/user-avatar";
import { CARD_SHOT, cardImages } from "@/lib/car-3d/thumbnails";
import type { RankedLeagueMember } from "@/lib/league-types";
import type { MemberRide } from "@/lib/member-ride";

const VIEWS = [
  { key: "list", label: "Liste" },
  { key: "paddock", label: "Paddock" },
  { key: "grid", label: "Grille" },
] as const;
type View = (typeof VIEWS)[number]["key"];

const STORAGE_KEY = "apex:league-ranking-view";

type RowProps = { member: RankedLeagueMember; rank: number; gap: number };

export function LeagueRanking({
  ranking,
  hasProvisionalScores,
}: {
  ranking: readonly RankedLeagueMember[];
  hasProvisionalScores: boolean;
}) {
  const [view, setView] = useState<View>("list");

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      const known = VIEWS.find((entry) => entry.key === stored);
      if (known) setView(known.key);
    } catch {
      // Storage blocked: the list stays the default.
    }
  }, []);

  function choose(next: View) {
    setView(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // The choice lasts until the page is left.
    }
  }

  const leaderPoints = ranking[0]?.totalPoints ?? 0;
  const rows = ranking.map((member, index) => ({
    member,
    rank: index + 1,
    gap: leaderPoints - member.totalPoints,
  }));

  return (
    <section
      aria-label="Classement de la ligue"
      className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface"
    >
      <div className="flex items-center justify-between gap-2 border-b border-borderSubtle bg-bgMain/80 py-1.5 pl-4 pr-1.5">
        <h2 className="hidden font-mono text-[11px] uppercase text-textMuted sm:block">
          Points saison
        </h2>
        <div
          role="group"
          aria-label="Affichage du classement"
          className="grid flex-1 grid-cols-3 gap-1 sm:max-w-xs"
        >
          {VIEWS.map((entry) => (
            <button
              key={entry.key}
              type="button"
              aria-pressed={view === entry.key}
              onClick={() => choose(entry.key)}
              className={`min-h-touch rounded-xl text-xs font-extrabold transition ${
                view === entry.key
                  ? "bg-surfaceAlt text-textMain"
                  : "text-textMuted hover:text-textMain"
              }`}
            >
              {entry.label}
            </button>
          ))}
        </div>
      </div>

      {view === "list" && (
        <ol className="divide-y divide-borderSubtle">
          {rows.map((row) => (
            <ListRow key={row.member.userId} {...row} />
          ))}
        </ol>
      )}
      {view === "paddock" && (
        <ol className="grid gap-2 p-2 sm:grid-cols-2">
          {rows.map((row) => (
            <PaddockCard key={row.member.userId} {...row} />
          ))}
        </ol>
      )}
      {view === "grid" && (
        <ol className="mx-auto grid max-w-md grid-cols-2 gap-x-2 px-2 pb-[68px] pt-3">
          {rows.map((row) => (
            <GridPlace key={row.member.userId} {...row} />
          ))}
        </ol>
      )}

      {hasProvisionalScores && (
        <p className="border-t border-borderSubtle bg-bgMain/60 px-4 py-2 text-[11px] text-amber-300/80">
          Certains points sont provisoires et peuvent encore changer.
        </p>
      )}
    </section>
  );
}

function MemberBadges({ member }: { member: RankedLeagueMember }) {
  return (
    <>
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
    </>
  );
}

function MemberName({
  member,
  className = "text-xs",
}: {
  member: RankedLeagueMember;
  className?: string;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`truncate font-extrabold text-textMain ${className}`}>
        {member.displayName}
      </span>
      <MemberBadges member={member} />
    </span>
  );
}

function Points({ member, gap }: { member: RankedLeagueMember; gap: number }) {
  return (
    <span className="mt-0.5 block whitespace-nowrap font-mono text-sm font-black tabular-nums text-textMain">
      {member.totalPoints} pts
      {gap > 0 && (
        <span className="text-xs font-normal text-textMuted">
          {" "}
          <span className="sr-only">, écart avec le premier : </span>−{gap}
        </span>
      )}
    </span>
  );
}

/** Favourite driver, else the team, else the way to choose them. */
function RideLabel({ ride, isMe }: { ride: MemberRide | null; isMe: boolean }) {
  if (!ride) {
    return isMe ? (
      <Link
        href="/profile"
        className="relative z-10 flex min-h-touch items-center text-xs font-bold text-telemetry underline underline-offset-2"
      >
        Choisir mon écurie
      </Link>
    ) : (
      <span className="mt-1 block text-xs text-textMuted">Sans écurie</span>
    );
  }
  if (!ride.driver) {
    return (
      <span className="mt-1 block truncate text-xs text-textMuted">
        {ride.teamName}
      </span>
    );
  }
  return (
    <span className="mt-1 flex items-center gap-1.5 text-xs text-textMuted">
      <DriverAvatar
        code={ride.driver.code}
        headshotUrl={ride.driver.headshotUrl}
        teamColorHex={ride.driver.color}
        size={28}
      />
      <span className="truncate">{ride.driver.name}</span>
      <span className="sr-only">, voiture {ride.teamName}</span>
    </span>
  );
}

function ListRow({ member, rank }: RowProps) {
  return (
    <li
      className={`flex items-center justify-between gap-2 px-4 py-3 ${
        member.isMe ? "bg-racingRed/10" : ""
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className={`w-5 font-mono text-xs font-black ${
            rank === 1 ? "text-amber-400" : "text-textMuted"
          }`}
        >
          {rank}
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
          <MemberName member={member} />
          <span className="mt-0.5 block font-mono text-[11px] text-textMuted">
            Dernière séance : {member.lastFinalPoints} pts
            {member.provisional && " · provisoire"}
          </span>
        </div>
      </div>
      <span className="shrink-0 font-mono text-sm font-black text-textMain">
        {member.totalPoints} pts
      </span>
    </li>
  );
}

function PaddockCard({ member, rank, gap }: RowProps) {
  const { ride } = member;
  const leader = rank === 1;
  const raceNumber = ride?.driver?.number ?? null;
  const src = useCarImage(cardImages, ride?.car ?? null, 0, raceNumber);

  return (
    <li
      className={`relative overflow-hidden rounded-xl border bg-bgMain ${
        leader ? "h-48 sm:col-span-2" : "h-[104px]"
      } ${member.isMe ? "border-racingRed ring-1 ring-racingRed" : "border-borderSubtle"}`}
      style={
        ride
          ? {
              backgroundImage: `linear-gradient(110deg, transparent 35%, ${ride.color}66)`,
            }
          : undefined
      }
    >
      {/* Also painted on the car, but too small to read at this size. */}
      {raceNumber !== null && (
        <span
          aria-hidden="true"
          className={`absolute right-3 font-mono font-black italic leading-none text-white/40 ${
            leader ? "top-3 text-6xl" : "top-2 text-4xl"
          }`}
        >
          {raceNumber}
        </span>
      )}
      <span
        aria-hidden="true"
        className={`absolute bottom-0 right-0 ${
          leader ? "w-[min(240px,68%)]" : "w-[150px]"
        }`}
        style={{ aspectRatio: `${CARD_SHOT.width} / ${CARD_SHOT.height}` }}
      >
        {src && (
          // A generated data URL: next/image has nothing to optimise here.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" className="block h-full w-full" />
        )}
      </span>
      <div className="relative flex gap-2.5 p-3">
        <span
          className={`shrink-0 font-mono font-black leading-none ${
            leader
              ? "w-7 text-3xl text-amber-400"
              : "w-6 pt-0.5 text-lg text-textMuted"
          }`}
        >
          {rank}
        </span>
        <div className={`min-w-0 ${leader ? "" : "max-w-[62%]"}`}>
          <MemberName
            member={member}
            className={leader ? "text-lg leading-tight" : "text-sm"}
          />
          <Points member={member} gap={gap} />
          <RideLabel ride={ride} isMe={member.isMe} />
        </div>
      </div>
    </li>
  );
}

/** Staggered like a starting grid: odd places left, even ones lower right. */
function GridPlace({ member, rank, gap }: RowProps) {
  const { ride } = member;
  return (
    <li
      className={`-mb-[56px] flex h-[124px] items-center gap-2 rounded border-t-2 px-1 ${
        rank % 2 === 0 ? "mt-[56px]" : ""
      } ${member.isMe ? "border-racingRed bg-racingRed/15" : "border-slate-600"}`}
    >
      <span className="text-slate-500">
        <GridCar
          car={ride?.car ?? null}
          accent={ride?.accent}
          color={ride?.color}
          raceNumber={ride?.driver?.number}
        />
      </span>
      <div className="min-w-0 flex-1">
        <span
          className={`flex items-center gap-1.5 font-mono text-[13px] font-extrabold ${
            rank === 1 ? "text-amber-400" : "text-textMuted"
          }`}
        >
          P{rank}
          {ride?.driver && ride.driver.number !== null && (
            <span className="font-normal text-textMuted">
              n°{ride.driver.number}
            </span>
          )}
          <MemberBadges member={member} />
        </span>
        <span className="block truncate text-sm font-extrabold text-textMain">
          {member.displayName}
        </span>
        <Points member={member} gap={gap} />
        <RideLabel ride={ride} isMe={member.isMe} />
      </div>
    </li>
  );
}
