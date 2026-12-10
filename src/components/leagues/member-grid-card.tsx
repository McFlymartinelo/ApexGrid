import Link from "next/link";
import { Crown, Lock, Pencil } from "lucide-react";

import { PODIUM_SLOTS } from "@/lib/grid-picks";
import { JOKER_LABELS } from "@/lib/jokers";
import type { MemberGrid } from "@/lib/league-types";
import type { BetKey } from "@/lib/domain";
import type {
  WeekendDriver,
  WeekendSessionView,
} from "@/lib/weekend-types";

export function MemberGridCard({
  member,
  session,
  drivers,
  rank,
  grandPrixId,
}: {
  member: MemberGrid;
  session: WeekendSessionView;
  drivers: WeekendDriver[];
  rank: number;
  grandPrixId: string;
}) {
  const driversByExternal = new Map(
    drivers.map((driver) => [driver.externalId, driver]),
  );

  return (
    <article
      className={`rounded-2xl border p-3.5 ${
        member.isMe
          ? "border-racingRed/40 bg-bgMain"
          : "border-borderSubtle bg-bgMain"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="font-mono text-xs font-black text-textMuted">
            #{rank}
          </span>
          <span
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${
              member.isMe
                ? "bg-racingRed text-white"
                : "border border-borderSubtle bg-surface text-textMain"
            }`}
          >
            {member.avatarSeed.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="text-xs font-extrabold leading-tight text-textMain">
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
          </div>
        </div>

        {member.masked ? (
          <span className="flex shrink-0 items-center gap-1 rounded-lg border border-borderSubtle bg-surface px-2 py-1 font-mono text-[11px] text-textMuted">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Masqué
          </span>
        ) : (
          <span
            className={`shrink-0 rounded-lg border px-2 py-1 font-mono text-[11px] font-bold ${
              member.submitted
                ? "border-telemetry/30 bg-telemetry/10 text-telemetry"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
          >
            {member.submitted ? "Validée" : "En attente"}
          </span>
        )}
      </div>

      {member.masked ? (
        <p className="mt-3 rounded-xl border border-borderSubtle bg-surface px-3 py-2.5 text-[11px] leading-relaxed text-textMuted">
          Les choix de ce joueur sont masqués jusqu&apos;à la révélation :
          verrouillage, ou départ − 5 min pour la course.
        </p>
      ) : member.picks === null ? (
        <p className="mt-3 rounded-xl border border-dashed border-borderSubtle bg-surface px-3 py-2.5 text-[11px] text-textMuted">
          Aucune grille enregistrée pour cette séance.
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-3 gap-1.5 font-mono text-[11px]">
            {PODIUM_SLOTS.map((slot) => {
              const externalId = member.picks?.[slot] ?? null;
              const driver = externalId
                ? driversByExternal.get(externalId)
                : undefined;
              return (
                <div
                  key={slot}
                  className="flex items-center justify-between gap-1 rounded-lg bg-surface px-2 py-1.5"
                >
                  <span className="font-bold text-textMuted">
                    {slot.toUpperCase()}
                  </span>
                  <span className="flex min-w-0 items-center gap-1">
                    {driver && (
                      <span
                        aria-hidden="true"
                        className="h-3 w-1 shrink-0 rounded-full"
                        style={{ backgroundColor: driver.teamColorHex }}
                      />
                    )}
                    <span className="truncate font-extrabold text-textMain">
                      {driver?.code ?? "—"}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>

          {(session.availableBets.includes("pole") ||
            session.availableBets.includes("fastest_lap") ||
            session.availableBets.includes("dnf")) && (
            <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px]">
              {session.availableBets
                .filter(
                  (bet) =>
                    bet === "pole" ||
                    bet === "fastest_lap" ||
                    bet === "dnf",
                )
                .map((bet) => {
                  const driver = member.picks?.[bet]
                    ? driversByExternal.get(member.picks[bet]!)
                    : undefined;
                  return (
                    <span
                      key={bet}
                      className="rounded-lg border border-borderSubtle bg-surface px-2 py-1"
                    >
                      {betLabel(bet)} :{" "}
                      <strong className="text-textMain">
                        {driver?.code ?? "—"}
                      </strong>
                    </span>
                  );
                })}
            </div>
          )}

          {member.jokers !== null && member.jokers.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px]">
              {member.jokers.map((type) => (
                <span
                  key={type}
                  className="rounded-lg border border-telemetry/30 bg-telemetry/10 px-2 py-1 font-bold text-telemetry"
                >
                  {JOKER_LABELS[type]}
                </span>
              ))}
            </div>
          )}

          {member.isMe && session.canEdit && (
            <Link
              href={`/grid?gp=${grandPrixId}&session=${session.type}`}
              className="mt-2.5 flex min-h-touch items-center justify-center gap-1.5 rounded-xl border border-racingRed/40 bg-racingRed/10 text-[11px] font-bold text-racingRedLight transition hover:bg-racingRed/15"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Modifier ma grille
            </Link>
          )}
        </>
      )}
    </article>
  );
}

function betLabel(bet: BetKey): string {
  switch (bet) {
    case "pole":
      return "POLE";
    case "fastest_lap":
      return "MT";
    case "dnf":
      return "DNF";
    default:
      return bet.toUpperCase();
  }
}
