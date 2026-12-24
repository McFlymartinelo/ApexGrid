"use client";

import { memo } from "react";

import { GridCar } from "@/components/grid/grid-car";
import type { DriverCar } from "@/lib/driver-car";
import { clamp, easeInOut, easeOut, mix } from "@/lib/easing";
import type { ArrivalCar, ArrivalSlot, GridArrival } from "@/lib/grid-arrival";

import { ReplayDialog, type ReplayFrame } from "./replay-dialog";

const WIDTH = 344;
const ROW = 106;
const STAGGER = 50;
const SLOT_WIDTH = 162;
const SLOT_HEIGHT = 96;

/* Timeline, in seconds. */
const LIGHTS_OUT = 1.95;
const SETTLE = 5.1;
const SETTLE_STEP = 0.34;

function slotPoint(index: number) {
  return {
    x: index % 2 === 0 ? 6 : 178,
    y: 10 + Math.floor(index / 2) * ROW + (index % 2) * STAGGER,
  };
}

const Car = memo(function Car({ driver }: { driver: DriverCar }) {
  return (
    <span className="block origin-top-left scale-[0.87]">
      <GridCar
        car={driver.car}
        accent={driver.teammate}
        color={driver.color}
      />
    </span>
  );
});

function MovingCar({
  car,
  time,
  height,
}: {
  car: ArrivalCar;
  time: number;
  height: number;
}) {
  // Drivers from outside the grid come from, or leave by, the bottom edge.
  const outside = { x: 96 + ((car.from ?? car.to ?? 0) % 2) * 60, y: height + 40 };
  const from = car.from === null ? outside : slotPoint(car.from);
  const to = car.to === null ? outside : slotPoint(car.to);
  const delay = car.to === null ? 0.5 : car.to * 0.07;
  const ratio = easeInOut((time - LIGHTS_OUT - 0.05 - delay) / 2.5);
  const arc = Math.sin(Math.PI * ratio);
  const moves = car.from !== car.to;
  // Same column: swing out so that cars overtake instead of crossing.
  const swing = moves && from.x === to.x ? (from.x > 100 ? -58 : 58) : 0;
  const turn = swing
    ? Math.sin(2 * Math.PI * ratio) * Math.sign(swing) * 7
    : arc * Math.sign(to.x - from.x) * 9;
  const x = mix(from.x, to.x, ratio) + swing * arc;
  const y = mix(from.y, to.y, ratio) - (moves ? 0 : 14 * arc);

  return (
    <span
      className="absolute left-0 top-0 h-24 w-[42px] will-change-transform"
      style={{
        transform: `translate(${x}px, ${y}px) rotate(${turn}deg)`,
        zIndex: ratio > 0 && ratio < 1 ? 2 : 1,
      }}
    >
      <Car driver={car.driver} />
    </span>
  );
}

function Slot({
  slot,
  time,
  settledAt,
}: {
  slot: ArrivalSlot;
  time: number;
  settledAt: number;
}) {
  const settled = time >= settledAt;
  const point = slotPoint(slot.position - 1);
  const exact = settled && slot.exact;

  return (
    <div
      className={`absolute rounded border-t-2 pl-[50px] pt-3 leading-tight ${
        exact ? "border-emerald-400 bg-emerald-500/15" : "border-slate-600"
      }`}
      style={{
        left: point.x - 4,
        top: point.y,
        width: SLOT_WIDTH,
        height: SLOT_HEIGHT,
      }}
    >
      <span
        className={`block font-mono text-[13px] font-extrabold ${
          slot.position === 1 ? "text-amber-400" : "text-textMuted"
        }`}
      >
        P{slot.position}
      </span>
      <span
        className="block"
        style={{
          opacity: settled
            ? easeOut((time - settledAt) / 0.45)
            : 1 - clamp((time - LIGHTS_OUT) / 0.4),
        }}
      >
        <span className="block truncate text-[15px] font-extrabold text-textMain">
          {(settled ? slot.finisherName : slot.predictedName) ?? "—"}
        </span>
        {settled && (
          <span
            className={`block font-mono text-sm font-extrabold ${
              exact
                ? "text-emerald-400"
                : slot.points > 0
                  ? "text-telemetry"
                  : "text-textMuted"
            }`}
          >
            +{Math.round(slot.points * easeOut((time - settledAt) / 0.45))}
          </span>
        )}
        <span className="block text-xs text-textMuted">
          {!settled
            ? "ton prono"
            : slot.exact
              ? "place exacte"
              : slot.predictedPosition !== null
                ? `prévu P${slot.predictedPosition}`
                : "non prévu"}
        </span>
      </span>
    </div>
  );
}

function StartLights({ time, top }: { time: number; top: number }) {
  const opacity = 1 - clamp((time - LIGHTS_OUT - 0.1) / 0.35);
  if (opacity === 0) return null;
  return (
    <div
      className="absolute left-1/2 z-10 flex w-[250px] -translate-x-1/2 justify-around rounded-2xl border border-borderSubtle bg-[#05060a] px-2.5 py-3.5"
      style={{ top, opacity }}
    >
      {[0, 1, 2, 3, 4].map((light) => (
        <span
          key={light}
          className={`h-[34px] w-[34px] rounded-full ${
            time > 0.35 + light * 0.27 && time < LIGHTS_OUT
              ? "bg-racingRed shadow-[0_0_18px_#E10600]"
              : "bg-[#2a1012]"
          }`}
        />
      ))}
    </div>
  );
}

function exactLabel(count: number): string {
  if (count === 0) return "Aucune place exacte";
  return count === 1 ? "1 place exacte" : `${count} places exactes`;
}

/** The predicted grid drives to the official one, then the points add up. */
export function GridArrivalReplay({
  sessionId,
  title,
  arrival,
}: {
  sessionId: string;
  title: string;
  arrival: GridArrival;
}) {
  const { slots, cars } = arrival;
  const height = slotPoint(slots.length - 1).y + SLOT_HEIGHT + 14;
  const settledAt = (index: number) =>
    SETTLE + (slots.length - 1 - index) * SETTLE_STEP;
  const extraAt = settledAt(0) + 0.7;
  const duration = extraAt + (arrival.extraPoints !== 0 ? 1.5 : 0.6);

  function frame(time: number): ReplayFrame {
    const places = slots.reduce(
      (sum, slot, index) =>
        sum + slot.points * easeOut((time - settledAt(index)) / 0.45),
      0,
    );
    return {
      points: places + arrival.extraPoints * easeOut((time - extraAt) / 0.8),
      label:
        time < LIGHTS_OUT
          ? "Ta grille est prête"
          : time < SETTLE
            ? "Direction l'arrivée"
            : time < extraAt
              ? "On compte tes points"
              : arrival.extraPoints !== 0
                ? `${exactLabel(arrival.exactCount)}, bonus et jokers compris`
                : exactLabel(arrival.exactCount),
      scene: (
        <>
          {slots.map((slot, index) => (
            <Slot
              key={slot.position}
              slot={slot}
              time={time}
              settledAt={settledAt(index)}
            />
          ))}
          {cars.map((car) => (
            <MovingCar
              key={car.driverExternalId}
              car={car}
              time={time}
              height={height}
            />
          ))}
          <StartLights time={time} top={Math.min(210, height / 2 - 32)} />
        </>
      ),
    };
  }

  return (
    <ReplayDialog
      storageKey={`apex:grid-arrival:${sessionId}`}
      title={title}
      buttonLabel="Revoir l'arrivée de ma grille"
      summary={`${arrival.total} points. ${exactLabel(arrival.exactCount)}.`}
      duration={duration}
      width={WIDTH}
      height={height}
      cars={cars.map((car) => car.driver)}
      frame={frame}
    />
  );
}
