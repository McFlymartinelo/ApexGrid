"use client";

import {
  ArrowDown,
  ArrowUp,
  CircleAlert,
  Flag,
  Loader2,
  Minus,
  Timer,
  Wifi,
  WifiOff,
} from "lucide-react";

import {
  useLiveStream,
  type LiveConnectionState,
} from "@/components/live/use-live-stream";
import { LocalTime } from "@/components/grid/local-time";
import type { LiveEventPayload } from "@/lib/live/events";
import type {
  LiveDriverView,
  LiveLeaderboardSnapshot,
} from "@/lib/live/view";

const CONNECTION_META: Record<
  LiveConnectionState,
  { label: string; className: string; icon: typeof Wifi }
> = {
  live: { label: "Connecté", className: "text-emerald-300", icon: Wifi },
  polling: { label: "Connexion lente", className: "text-amber-300", icon: Timer },
  offline: { label: "Hors ligne", className: "text-rose-300", icon: WifiOff },
  connecting: {
    label: "Connexion…",
    className: "text-textMuted",
    icon: Loader2,
  },
};

function DeltaBadge({ delta }: { delta: number }) {
  if (delta > 0) {
    return (
      <span className="flex w-10 shrink-0 items-center gap-0.5 font-mono text-[11px] font-bold text-emerald-300">
        <ArrowUp className="h-3 w-3" aria-hidden="true" />
        {delta}
      </span>
    );
  }
  if (delta < 0) {
    return (
      <span className="flex w-10 shrink-0 items-center gap-0.5 font-mono text-[11px] font-bold text-rose-300">
        <ArrowDown className="h-3 w-3" aria-hidden="true" />
        {Math.abs(delta)}
      </span>
    );
  }
  return (
    <span className="flex w-10 shrink-0 items-center gap-0.5 font-mono text-[11px] text-textMuted">
      <Minus className="h-3 w-3" aria-hidden="true" />
    </span>
  );
}

function eventLabel(event: LiveEventPayload): string {
  switch (event.kind) {
    case "SAFETY_CAR":
      return "Safety Car déployée";
    case "RETIREMENT":
      return `Abandon — ${event.code}`;
    case "PODIUM_OVERTAKE":
      return `${event.code} entre dans le top 3 (P${event.position})`;
  }
}

const TYRE_STYLES: Record<
  NonNullable<LiveDriverView["tyreCompound"]>,
  { short: string; className: string }
> = {
  SOFT: { short: "S", className: "border-rose-400 text-rose-300" },
  MEDIUM: { short: "M", className: "border-amber-400 text-amber-300" },
  HARD: { short: "H", className: "border-slate-200 text-slate-100" },
  INTERMEDIATE: { short: "I", className: "border-emerald-400 text-emerald-300" },
  WET: { short: "W", className: "border-sky-400 text-sky-300" },
};

function TyreBadge({
  compound,
  age,
}: {
  compound: NonNullable<LiveDriverView["tyreCompound"]>;
  age: number | null;
}) {
  const style = TYRE_STYLES[compound];
  return (
    <span
      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 font-mono text-[8px] font-extrabold ${style.className}`}
      title={`${compound}${age === null ? "" : ` · ${age} tours`}`}
    >
      {style.short}
    </span>
  );
}

function pointOnTrack(progress: number): { x: number; y: number } {
  const angle = progress * Math.PI * 2 - Math.PI / 2;
  return {
    x: 180 + 145 * Math.cos(angle),
    y: 60 + 36 * Math.sin(angle),
  };
}

function TrackMap({
  drivers,
  safetyCarDeployed,
}: {
  drivers: LiveDriverView[];
  safetyCarDeployed: boolean;
}) {
  const visible = drivers
    .flatMap((driver) =>
      driver.trackProgress === null
        ? []
        : [{ driver, progress: driver.trackProgress }],
    )
    .slice(0, 12);

  if (visible.length === 0) return null;

  return (
    <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
          Carte · positions
        </h2>
        <span className="font-mono text-[10px] text-textMuted">
          {visible.length} en piste
        </span>
      </div>
      <div className="relative mt-2 h-28 overflow-hidden rounded-xl border border-borderSubtle bg-[#0A0D13]">
        <svg
          viewBox="0 0 360 120"
          className="h-full w-full"
          role="img"
          aria-label="Positions estimées des voitures sur le circuit"
        >
          <ellipse
            cx="180"
            cy="60"
            rx="145"
            ry="36"
            fill="none"
            stroke="#232A3B"
            strokeWidth="9"
          />
          <ellipse
            cx="180"
            cy="60"
            rx="145"
            ry="36"
            fill="none"
            stroke="#E10600"
            strokeWidth="2"
            opacity="0.55"
          />
          {visible.map(({ driver, progress }) => {
            const point = pointOnTrack(progress);
            return (
              <circle
                key={driver.driverNumber}
                cx={point.x}
                cy={point.y}
                r="4.5"
                fill={driver.teamColorHex}
                stroke="#0B0D12"
                strokeWidth="1.5"
              >
                <title>{`${driver.code} · P${driver.position ?? "—"}`}</title>
              </circle>
            );
          })}
          {safetyCarDeployed && (
            <g>
              <circle cx="180" cy="24" r="5" fill="#FBBF24" />
              <text
                x="180"
                y="15"
                textAnchor="middle"
                fill="#FBBF24"
                fontSize="7"
                fontFamily="monospace"
                fontWeight="700"
              >
                SC
              </text>
            </g>
          )}
        </svg>
        <div className="absolute inset-x-2 bottom-1 flex flex-wrap gap-x-2 gap-y-0.5">
          {visible.slice(0, 8).map(({ driver }) => (
            <span
              key={driver.driverNumber}
              className="flex items-center gap-1 font-mono text-[7px] text-textMuted"
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: driver.teamColorHex }}
                aria-hidden="true"
              />
              {driver.code}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LiveLeaderboard({
  sessionId,
  leagueId,
  sessionLabel,
  initialSnapshot,
}: {
  sessionId: string;
  leagueId: string;
  sessionLabel: string;
  initialSnapshot: LiveLeaderboardSnapshot;
}) {
  const { snapshot, events, connection } = useLiveStream({
    sessionId,
    leagueId,
    initialSnapshot,
  });

  if (!snapshot) {
    return (
      <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
        <h2 className="text-sm font-extrabold text-textMain">
          Direct indisponible
        </h2>
        <p className="mt-1 text-[11px] text-textMuted">
          Le direct commence dans un instant.
        </p>
      </section>
    );
  }

  const meta = CONNECTION_META[connection];
  const ConnectionIcon = meta.icon;
  const activeDrivers = snapshot.drivers.filter(
    (driver) => !driver.retired && driver.position !== null,
  );
  const retiredDrivers = snapshot.drivers.filter((driver) => driver.retired);

  return (
    <div className="space-y-3">
      <section className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 font-mono text-[11px] font-extrabold text-rose-200">
              <span
                className="h-2 w-2 animate-pulse rounded-full bg-rose-400"
                aria-hidden="true"
              />
              EN DIRECT
            </span>
            <span className="text-sm font-extrabold text-textMain">
              {sessionLabel}
            </span>
            {snapshot.currentLap !== null && (
              <span className="rounded-full border border-borderSubtle bg-bgMain px-2.5 py-1 font-mono text-[11px] font-extrabold tabular-nums text-textMain">
                Tour {snapshot.currentLap}
                {snapshot.totalLaps !== null && (
                  <span className="text-textMuted">/{snapshot.totalLaps}</span>
                )}
              </span>
            )}
            <span className="font-mono text-[11px] text-textMuted">
              estimation non officielle
            </span>
          </div>
          <div className="flex items-center gap-3">
            {snapshot.capturedAtUtc && (
              <span className="font-mono text-[11px] text-textMuted">
                à{" "}
                <LocalTime iso={snapshot.capturedAtUtc} mode="time" />
              </span>
            )}
            <span
              className={`flex items-center gap-1.5 font-mono text-[11px] font-bold ${meta.className}`}
              title="État de la connexion live"
            >
              <ConnectionIcon
                className={`h-3.5 w-3.5 ${
                  connection === "connecting" ? "animate-spin" : ""
                }`}
                aria-hidden="true"
              />
              {meta.label}
            </span>
          </div>
        </div>
        {snapshot.health !== "OK" && (
          <p className="mt-2 flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-200">
            <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {snapshot.health === "BLOCKED"
              ? "Le direct est interrompu pour le moment."
              : "Le direct est perturbé, le classement peut avoir du retard."}
          </p>
        )}
        {connection === "offline" && (
          <p className="mt-2 text-[11px] text-amber-200/80">
            Connexion perdue. Le classement reprendra tout seul.
          </p>
        )}
      </section>

      <div className="grid gap-3 lg:grid-cols-[1.35fr_1fr]">
        <section className="overflow-hidden rounded-2xl border border-borderSubtle bg-surface">
          <div className="flex items-center justify-between gap-2 border-b border-borderSubtle bg-bgMain/80 px-4 py-2.5 font-mono text-[11px] uppercase text-textMuted">
            <span>Classement estimé</span>
            <span>+ estimation / total</span>
          </div>
          <div className="divide-y divide-borderSubtle">
            {snapshot.members.map((member) => (
              <div
                key={member.userId}
                className={`flex items-center gap-2 px-3 py-2.5 ${
                  member.isMe ? "bg-racingRed/10" : ""
                }`}
              >
                <span
                  className={`w-5 shrink-0 font-mono text-xs font-black ${
                    member.rank === 1 ? "text-amber-400" : "text-textMuted"
                  }`}
                >
                  {member.rank > 0 ? member.rank : "—"}
                </span>
                <DeltaBadge delta={member.delta} />
                <span
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${
                    member.isMe
                      ? "bg-racingRed text-white"
                      : "border border-borderSubtle bg-bgMain text-textMain"
                  }`}
                >
                  {member.avatarSeed.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-extrabold text-textMain">
                      {member.displayName}
                    </span>
                    {member.isMe && (
                      <span className="rounded bg-telemetry/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-telemetry">
                        Moi
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block font-mono text-[10px] text-textMuted">
                    ~{member.livePoints} pts ce GP · {member.officialPoints} pts
                    saison
                  </span>
                </div>
                <div className="shrink-0 text-right">
                  <span className="block font-mono text-sm font-black text-rose-300">
                    ~{member.livePoints}
                  </span>
                  <span className="block font-mono text-[10px] text-textMuted">
                    {member.totalPoints} total
                  </span>
                </div>
              </div>
            ))}
          </div>
          <p className="border-t border-borderSubtle bg-bgMain/60 px-4 py-2 text-[10px] leading-relaxed text-textMuted">
            Points estimés pendant la séance. Tes vrais points arrivent avec le
            résultat.
          </p>
        </section>

        <div className="space-y-3">
          <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
                Piste en direct
              </h2>
              <span className="font-mono text-[11px] text-textMuted">
                {activeDrivers.length} en piste
              </span>
            </div>
            <ul className="mt-2 space-y-1">
              {activeDrivers.map((driver) => (
                <li
                  key={driver.driverNumber}
                  className="flex items-center gap-2 text-[11px]"
                >
                  <span className="w-4 shrink-0 text-right font-mono font-bold text-textMuted">
                    {driver.position}
                  </span>
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: driver.teamColorHex }}
                    aria-hidden="true"
                  />
                  <span className="w-9 shrink-0 font-mono font-bold text-textMain">
                    {driver.code}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-textMuted">
                    {driver.fullName}
                  </span>
                  {driver.tyreCompound && (
                    <TyreBadge
                      compound={driver.tyreCompound}
                      age={driver.tyreAge}
                    />
                  )}
                  <span className="shrink-0 font-mono text-[10px] text-textMuted">
                    {driver.interval ?? `${driver.lapsCompleted ?? "—"} tr.`}
                  </span>
                </li>
              ))}
            </ul>
            {retiredDrivers.length > 0 && (
              <div className="mt-2 border-t border-borderSubtle pt-2">
                <span className="font-mono text-[10px] uppercase text-textMuted">
                  Abandons
                </span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {retiredDrivers.map((driver) => (
                    <span
                      key={driver.driverNumber}
                      className="rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-rose-300"
                    >
                      {driver.code} OUT
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>

          {activeDrivers.some((driver) => driver.trackProgress !== null) && (
            <TrackMap
              drivers={activeDrivers}
              safetyCarDeployed={snapshot.safetyCarDeployed === true}
            />
          )}

          <section className="rounded-2xl border border-borderSubtle bg-surface p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-mono text-[11px] font-bold uppercase tracking-[0.12em] text-textMain">
                Fil des événements
              </h2>
              <Flag className="h-3.5 w-3.5 text-textMuted" aria-hidden="true" />
            </div>
            {events.length === 0 ? (
              <p className="mt-2 text-[11px] text-textMuted">
                Aucun événement pour l&apos;instant.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5">
                {events.slice(0, 8).map((event, index) => (
                  <li
                    key={`${event.kind}-${index}`}
                    className={`flex items-start gap-2 text-[11px] ${
                      event.kind === "SAFETY_CAR"
                        ? "text-amber-200"
                        : event.kind === "RETIREMENT"
                          ? "text-rose-200"
                          : "text-telemetry"
                    }`}
                  >
                    <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current" />
                    {eventLabel(event)}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
