"use client";

import { memo } from "react";

import { GridCar } from "@/components/grid/grid-car";
import { UserAvatar } from "@/components/ui/user-avatar";
import type { DriverCar } from "@/lib/driver-car";
import { clamp, easeInOut, mix } from "@/lib/easing";
import {
  compareRacers,
  pickLanes,
  type LeagueRace,
  type LeagueRacer,
} from "@/lib/league-race";

import { ReplayDialog, type ReplayFrame } from "./replay-dialog";

const WIDTH = 344;
const TRACK_HEIGHT = 372;
const RANK_STEP = 51;
/** The two kerbs and the dashes repeat every 576 px (lcm of 36 and 64). */
const TRACK_PERIOD = 576;
const SPEED = 620;

/* Timeline, in seconds. */
const FIRST_STEP = 1;

const Car = memo(function Car({ driver }: { driver: DriverCar | null }) {
  return (
    <GridCar
      car={driver?.car ?? null}
      accent={driver?.teammate}
      color={driver?.color ?? "#94A3B8"}
    />
  );
});

function ordinal(rank: number): string {
  return rank === 1 ? "1re place" : `${rank}e place`;
}

function scoreAt(racer: LeagueRacer, time: number, stepDuration: number) {
  return racer.gains.reduce(
    (sum, points, step) =>
      sum +
      points *
        easeInOut((time - FIRST_STEP - step * stepDuration - 0.15) / 0.7),
    0,
  );
}

/** Each revealed place moves the players by the points it brings them. */
export function LeagueRaceReplay({ race }: { race: LeagueRace }) {
  const { racers, steps } = race;
  const lanes = pickLanes(racers);
  const laneWidth = WIDTH / lanes.length;
  const height = TRACK_HEIGHT + 12 + lanes.length * RANK_STEP;
  // Qualifying only has three places: give them more time.
  const stepDuration = steps.length < 6 ? 1.5 : 0.95;
  const finishAt = FIRST_STEP + steps.length * stepDuration;
  const duration = finishAt + 2.4;

  const totals = lanes.map((racer) => racer.total);
  const spread = Math.max(120, Math.max(...totals) - Math.min(...totals));

  const final = [...racers].sort((a, b) =>
    compareRacers(
      { points: a.total, name: a.displayName },
      { points: b.total, name: b.displayName },
    ),
  );
  const winner = final[0]!;
  const tied = final[1]?.total === winner.total;
  const headline = tied
    ? "Égalité en tête"
    : winner.isMe
      ? "Tu gagnes la course"
      : `${winner.displayName} gagne la course`;
  const myRank = final.findIndex((racer) => racer.isMe) + 1;

  function frame(time: number): ReplayFrame {
    const points = new Map(
      racers.map((racer) => [
        racer.userId,
        scoreAt(racer, time, stepDuration),
      ]),
    );
    const pointsOf = (racer: LeagueRacer) => points.get(racer.userId) ?? 0;
    const order = [...racers].sort((a, b) =>
      compareRacers(
        { points: pointsOf(a), name: a.displayName },
        { points: pointsOf(b), name: b.displayName },
      ),
    );
    const shown = order.filter((racer) => lanes.includes(racer));
    const lead = Math.max(...lanes.map(pointsOf));

    const step = Math.floor((time - FIRST_STEP) / stepDuration);
    const activeStep = step >= 0 && step < steps.length ? step : null;
    const inStep = time - FIRST_STEP - step * stepDuration;
    const gainOpacity =
      clamp((inStep - 0.15) / 0.2) *
      (1 - clamp((inStep - stepDuration + 0.2) / 0.2));

    const launch = easeInOut((time - 0.3) / 1.2);
    const braking = clamp((time - finishAt) / 1.6);
    const distance =
      SPEED * Math.max(0, Math.min(time, finishAt) - 0.3) * launch +
      SPEED * 0.8 * (1 - (1 - braking) ** 2);
    const offset = `${distance % TRACK_PERIOD}px`;
    const finish = easeInOut((time - finishAt) / 1.3);

    const me = racers.find((racer) => racer.isMe);
    return {
      points: me ? pointsOf(me) : lead,
      label:
        time < finishAt || !me
          ? me
            ? "Ton score"
            : "Score du leader"
          : `${ordinal(myRank)} sur ${racers.length}`,
      scene: (
        <>
          <div
            className="absolute inset-x-0 top-0 overflow-hidden bg-[#1a1e28]"
            style={{ height: TRACK_HEIGHT }}
          >
            {["left-0", "right-0"].map((side) => (
              <span
                key={side}
                className={`absolute inset-y-0 w-[7px] ${side}`}
                style={{
                  background:
                    "repeating-linear-gradient(#E10600 0 18px, #F4F6FA 18px 36px)",
                  backgroundPositionY: offset,
                }}
              />
            ))}
            {lanes.slice(1).map((racer, index) => (
              <span
                key={racer.userId}
                className="absolute inset-y-0 w-0.5"
                style={{
                  left: (index + 1) * laneWidth,
                  background:
                    "repeating-linear-gradient(rgba(255,255,255,.2) 0 26px, transparent 26px 64px)",
                  backgroundPositionY: offset,
                }}
              />
            ))}
            <span
              className="absolute inset-x-[7px] h-7"
              style={{
                background:
                  "conic-gradient(#F4F6FA 25%, #0B0D12 0 50%, #F4F6FA 0 75%, #0B0D12 0) 0 0 / 14px 14px",
                transform: `translateY(${mix(-40, 262, finish)}px)`,
              }}
            />
            {lanes.map((racer, lane) => {
              const gap = clamp((lead - pointsOf(racer)) / spread) * 160;
              const y = mix(226, 62 + gap, launch) - finish * 14;
              const gain =
                activeStep === null ? 0 : (racer.gains[activeStep] ?? 0);
              return (
                <div
                  key={racer.userId}
                  className="absolute top-0 flex w-12 flex-col items-center will-change-transform"
                  style={{
                    left: (lane + 0.5) * laneWidth - 24,
                    transform: `translate(${
                      Math.sin(time * 3 + lane * 2) * 1.5 * (1 - finish)
                    }px, ${y}px)`,
                  }}
                >
                  {gain !== 0 && (
                    <span
                      className={`absolute -top-6 z-10 whitespace-nowrap rounded-md bg-bgMain/90 px-1.5 font-mono text-[15px] font-extrabold ${
                        activeStep !== null && racer.exact[activeStep]
                          ? "text-emerald-400"
                          : "text-textMain"
                      }`}
                      style={{ opacity: gainOpacity }}
                    >
                      {gain > 0 ? `+${gain}` : gain}
                    </span>
                  )}
                  <Car driver={racer.car} />
                  <UserAvatar
                    userId={racer.userId}
                    seed={racer.avatarSeed}
                    color={racer.avatarColor}
                    version={racer.avatarVersion}
                    size={26}
                    className={racer.isMe ? "ring-2 ring-racingRed" : ""}
                  />
                </div>
              );
            })}
            <span className="absolute left-1/2 top-2.5 z-20 max-w-[300px] -translate-x-1/2 truncate rounded-xl bg-bgMain/90 px-3.5 py-1.5 text-sm font-bold text-textMain">
              {time < FIRST_STEP
                ? "Départ de la ligue"
                : activeStep !== null
                  ? steps[activeStep]
                  : headline}
            </span>
          </div>

          {lanes.map((racer) => (
            <div
              key={racer.userId}
              className={`absolute inset-x-3 flex h-[46px] items-center gap-2.5 rounded-xl px-3.5 transition-transform duration-300 ${
                racer.isMe ? "z-10 bg-[#243049]" : "bg-surface"
              }`}
              style={{
                top: TRACK_HEIGHT + 10,
                transform: `translateY(${shown.indexOf(racer) * RANK_STEP}px)`,
              }}
            >
              <span className="w-6 shrink-0 font-mono text-sm font-extrabold text-textMuted">
                {order.indexOf(racer) + 1}
              </span>
              <span
                className="h-[22px] w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: racer.car?.color ?? "#94A3B8" }}
              />
              <span className="min-w-0 flex-1 truncate text-[15px] font-bold text-textMain">
                {racer.isMe ? "Toi" : racer.displayName}
              </span>
              <span className="shrink-0 font-mono text-base font-extrabold tabular-nums text-textMain">
                {Math.round(pointsOf(racer))}
              </span>
            </div>
          ))}
        </>
      ),
    };
  }

  return (
    <section className="space-y-3 rounded-2xl border border-borderSubtle bg-surface p-4">
      <div>
        <h2 className="text-sm font-extrabold text-textMain">
          La course de la ligue
        </h2>
        <p className="mt-0.5 text-xs leading-relaxed text-textMuted">
          {race.title}. Chacun roule dans la voiture du vainqueur qu&apos;il a
          choisi.
        </p>
      </div>
      <ReplayDialog
        storageKey={`apex:league-race:${race.leagueId}:${race.sessionId}`}
        title={race.title}
        buttonLabel="Revoir la course"
        summary={`${headline}. ${final
          .map((racer) => `${racer.displayName}, ${racer.total} points`)
          .join(". ")}.`}
        duration={duration}
        width={WIDTH}
        height={height}
        cars={lanes.map((racer) => racer.car)}
        frame={frame}
      />
    </section>
  );
}
