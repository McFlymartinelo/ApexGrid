"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Play, RotateCcw, X } from "lucide-react";

import type { DriverCar } from "@/lib/driver-car";
import { gridImages } from "@/lib/car-3d/thumbnails";
import { clamp } from "@/lib/easing";

/** The lights do not wait longer than this for the 3D cars. */
const MAX_LOADING_MS = 2_500;

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** True once per key and per device, so a result never replays by itself. */
function claimFirstView(key: string): boolean {
  try {
    if (window.localStorage.getItem(key)) return false;
    window.localStorage.setItem(key, "1");
    return true;
  } catch {
    // Storage disabled: the button stays available, nothing opens by itself.
    return false;
  }
}

/** Scales a fixed-size scene to the room left in the dialog. */
function FitScene({
  width,
  height,
  children,
}: {
  width: number;
  height: number;
  children: ReactNode;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () =>
      setScale(
        Math.min(1.25, box.clientWidth / width, box.clientHeight / height),
      );
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, [width, height]);

  return (
    <div ref={boxRef} className="relative min-h-0 flex-1 overflow-hidden">
      <div
        className="absolute left-1/2 top-1/2 overflow-hidden"
        style={{
          width,
          height,
          transform: `translate(-50%, -50%) scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export type ReplayFrame = { scene: ReactNode; label: string; points: number };

/**
 * Button that opens a result animation. It also opens by itself the first time
 * the result is seen, except with reduced motion, where only the final frame
 * is shown, on demand.
 */
export function ReplayDialog({
  storageKey,
  title,
  buttonLabel,
  summary,
  duration,
  width,
  height,
  cars,
  frame,
}: {
  storageKey: string;
  title: string;
  buttonLabel: string;
  /** The outcome in one sentence, for screen readers. */
  summary: string;
  /** Seconds. */
  duration: number;
  width: number;
  height: number;
  cars: readonly (DriverCar | null)[];
  /** Pure function of the elapsed seconds. */
  frame: (time: number) => ReplayFrame;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const carsRef = useRef(cars);
  const [open, setOpen] = useState(false);
  const [run, setRun] = useState(0);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const finished = open && !playing;

  function start() {
    const still = prefersReducedMotion();
    setTime(still ? duration : 0);
    setPlaying(!still);
    setRun((current) => current + 1);
    setOpen(true);
  }

  useEffect(() => {
    if (prefersReducedMotion() || !claimFirstView(storageKey)) return;
    setTime(0);
    setPlaying(true);
    setOpen(true);
  }, [storageKey]);

  useEffect(() => {
    if (open && !dialogRef.current?.open) dialogRef.current?.showModal();
  }, [open]);

  useEffect(() => {
    if (!open || !playing) return;
    let active = true;
    let request = 0;
    let elapsed = 0;
    let last = 0;

    const tick = (now: number) => {
      // A hidden tab pauses instead of jumping to the end.
      elapsed = Math.min(duration, elapsed + clamp((now - last) / 1000, 0, 0.1));
      last = now;
      setTime(elapsed);
      if (elapsed < duration) request = requestAnimationFrame(tick);
      else setPlaying(false);
    };

    const loaded = Promise.all(
      carsRef.current.map((entry) => entry?.car && gridImages(entry.car)),
    );
    const timeout = new Promise((resolve) =>
      window.setTimeout(resolve, MAX_LOADING_MS),
    );
    void Promise.race([loaded, timeout]).then(() => {
      if (!active) return;
      last = performance.now();
      request = requestAnimationFrame(tick);
    });

    return () => {
      active = false;
      cancelAnimationFrame(request);
    };
  }, [open, playing, run, duration]);

  const current = open ? frame(time) : null;

  return (
    <>
      <button
        type="button"
        onClick={start}
        className="flex min-h-touch w-full items-center justify-center gap-2 rounded-xl border border-borderSubtle bg-bgMain px-4 text-sm font-extrabold text-textMain transition hover:bg-surfaceAlt"
      >
        <Play className="h-4 w-4 text-racingRedLight" aria-hidden="true" />
        {buttonLabel}
      </button>

      {current && (
        <dialog
          ref={dialogRef}
          aria-label={title}
          onClose={() => {
            setOpen(false);
            setPlaying(false);
          }}
          className="!m-auto flex h-dvh max-h-none w-full max-w-none flex-col overflow-hidden bg-bgMain p-0 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] text-textMain backdrop:bg-black/80 sm:h-[min(94dvh,820px)] sm:max-w-[420px] sm:rounded-3xl sm:border sm:border-borderSubtle"
        >
          <div className="flex items-center justify-between gap-2 border-b border-borderSubtle py-1.5 pl-4 pr-1.5">
            <h2 className="min-w-0 truncate text-sm font-extrabold">{title}</h2>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Fermer"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-textMuted transition hover:text-textMain"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>

          <p className="sr-only">{summary}</p>
          <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col">
            <FitScene width={width} height={height}>
              {current.scene}
            </FitScene>
            <div className="flex items-center justify-between gap-3 border-t border-borderSubtle bg-surface px-4 pt-3">
              <span className="text-[13px] text-textMuted">
                {current.label}
              </span>
              <span className="shrink-0 font-mono text-2xl font-black tabular-nums text-telemetry">
                {Math.round(current.points)} pts
              </span>
            </div>
          </div>

          <div className="flex gap-2 bg-surface p-3">
            {finished ? (
              <>
                <button
                  type="button"
                  onClick={start}
                  className="flex min-h-touch flex-1 items-center justify-center gap-2 rounded-xl border border-borderSubtle text-sm font-bold transition hover:bg-surfaceAlt"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Revoir
                </button>
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="min-h-touch flex-1 rounded-xl bg-racingRed text-sm font-extrabold text-white transition hover:brightness-110"
                >
                  Continuer
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setTime(duration);
                  setPlaying(false);
                }}
                className="min-h-touch flex-1 rounded-xl border border-borderSubtle text-sm font-bold transition hover:bg-surfaceAlt"
              >
                Passer
              </button>
            )}
          </div>
        </dialog>
      )}
    </>
  );
}
