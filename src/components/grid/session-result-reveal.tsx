"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Trophy } from "lucide-react";

import type { SessionStatus } from "@/lib/domain";

/** Fired by the dev panel to replay the reveal without a page reload. */
export const RESULT_REVEAL_REPLAY_EVENT = "apex:replay-result-reveal";

const CONFETTI_COLORS = [
  "#FFD166",
  "#EF476F",
  "#06D6A0",
  "#118AB2",
  "#F78C6B",
  "#A78BFA",
];

/**
 * Deterministic confetti layout: generated once at module load so the server
 * and client renders agree, then animated with CSS variables.
 */
const CONFETTI = Array.from({ length: 28 }, (_, index) => {
  const angle = (index / 28) * Math.PI * 2;
  const distance = 80 + (index % 6) * 20;
  return {
    dx: `${Math.round(Math.cos(angle) * distance)}px`,
    dy: `${Math.round(Math.sin(angle) * distance + 34)}px`,
    rot: `${(index * 47) % 360}deg`,
    color: CONFETTI_COLORS[index % CONFETTI_COLORS.length]!,
    delay: `${(index % 7) * 35}ms`,
    duration: `${720 + (index % 4) * 110}ms`,
  };
});

type ConfettiStyle = CSSProperties & {
  "--dx": string;
  "--dy": string;
  "--rot": string;
};

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

function useCountUp(target: number, active: boolean, nonce: number): number {
  const [value, setValue] = useState(active ? 0 : target);

  useEffect(() => {
    if (!active) {
      setValue(target);
      return;
    }

    setValue(0);
    let frame = 0;
    const startedAt = performance.now();
    const duration = 900;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, active, nonce]);

  return value;
}

/**
 * One-shot reveal when a scored session (qualifying, sprint or race) is
 * displayed. The overlay is decorative and non-blocking; the real result and
 * score stay in the page underneath.
 */
export function SessionResultReveal({
  sessionId,
  status,
  label,
  total,
  paidHits,
  exactHits,
}: {
  sessionId: string;
  status: SessionStatus;
  label: string;
  total: number;
  paidHits: number;
  exactHits: number;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const [revealing, setRevealing] = useState(false);
  const [nonce, setNonce] = useState(0);
  const timerRef = useRef<number | null>(null);
  const display = useCountUp(total, revealing, nonce);

  const showReveal = useCallback(() => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setNonce((current) => current + 1);
    setRevealing(true);
    timerRef.current = window.setTimeout(() => {
      setRevealing(false);
      timerRef.current = null;
    }, 2_600);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  // Automatic one-shot reveal, once per session and status.
  useEffect(() => {
    if (
      reducedMotion ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      setRevealing(false);
      return;
    }

    const key = `apex:result-reveal:${sessionId}:${status}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      // Private mode / storage disabled: still show the reveal once.
    }

    showReveal();
  }, [sessionId, status, reducedMotion, showReveal]);

  // Dev panel: replay the animation on demand.
  useEffect(() => {
    const onReplay = (event: Event) => {
      const detail = (event as CustomEvent<{ sessionId?: string }>).detail;
      if (detail?.sessionId && detail.sessionId !== sessionId) return;
      showReveal();
    };

    window.addEventListener(RESULT_REVEAL_REPLAY_EVENT, onReplay);
    return () =>
      window.removeEventListener(RESULT_REVEAL_REPLAY_EVENT, onReplay);
  }, [sessionId, showReveal]);

  if (!revealing) return null;

  const hitLabel =
    paidHits > 0
      ? `${paidHits} pronostic${paidHits > 1 ? "s" : ""} payant${paidHits > 1 ? "s" : ""}`
      : "Pas de points cette fois";
  const exactLabel =
    exactHits > 0
      ? ` · ${exactHits} exact${exactHits > 1 ? "s" : ""}`
      : "";

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-black/20 p-4"
    >
      <div
        key={nonce}
        className="result-reveal-card relative w-full max-w-sm overflow-hidden rounded-3xl border border-telemetry/30 bg-bgMain/95 p-6 text-center shadow-2xl shadow-telemetry/10 backdrop-blur-md"
      >
        <div className="absolute inset-0 overflow-hidden">
          {total > 0 &&
            CONFETTI.map((piece, index) => (
              <span
                key={index}
                className="result-confetti absolute left-1/2 top-1/2 h-2 w-1 rounded-sm"
                style={
                  {
                    "--dx": piece.dx,
                    "--dy": piece.dy,
                    "--rot": piece.rot,
                    backgroundColor: piece.color,
                    animationDelay: piece.delay,
                    animationDuration: piece.duration,
                  } as ConfettiStyle
                }
              />
            ))}
        </div>

        <div className="relative">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-telemetry/30 bg-telemetry/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-telemetry">
            <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            Résultats {status}
          </span>
          <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.16em] text-textMuted">
            {label}
          </p>
          <p className="mt-1 font-mono text-5xl font-black tabular-nums text-telemetry">
            {total > 0 ? "+" : ""}
            {display}
            <span className="ml-1 text-lg font-bold text-telemetry/80">pts</span>
          </p>
          <p className="mt-2 text-[11px] text-textMuted">
            {hitLabel}
            {exactLabel}
          </p>
        </div>
      </div>
    </div>
  );
}
